"""
Tests for the survey ARCHIVE flow (archive -> restore | permanent delete from the archive):

  POST /{org_slug}/surveys/{id}/archive   survey_archive   (workspace `write`)
  POST /{org_slug}/surveys/{id}/restore   survey_restore   (workspace `write`)
  POST /{org_slug}/surveys/{id}/delete    survey_delete    (workspace `manage`; ARCHIVED only;
                                                            typed-name confirmation when the survey
                                                            has responses)

Same harness as tests/test_surveys_admin.py (real TenantSlugMiddleware, session Client).
"""
import pytest
from django.contrib.auth import get_user_model
from django.db import connection
from django.test import Client
from django_tenants.utils import get_public_schema_name, schema_context

from apps.organizations.enums import MembershipStatus, OrgRole
from apps.organizations.models import Membership, Organization
from apps.organizations.services import create_organization
from apps.responses.models import Response
from apps.surveys import services
from apps.surveys.enums import SurveyStatus
from apps.surveys.models import Survey
from apps.teams.enums import WorkspaceAccess
from apps.teams.models import Team, TeamMembership, WorkspaceTeam
from apps.workspaces.enums import EnvType
from apps.workspaces.models import Environment, Workspace

User = get_user_model()
SLUG = "archive-org"
NAME = "Archive Me Survey"
LANGUAGES = [{"code": "en", "label": "English", "default": True}]
QUESTIONS = [{"id": "q1", "type": "openText", "headline": {"default": "Hi"}, "required": False,
              "config": {"inputType": "short"}}]


@pytest.fixture
def client():
    return Client()


def _mk_user(email):
    connection.set_schema_to_public()
    User.objects.filter(email=email).delete()
    return User.objects.create_user(email=email, password="x", is_verified=True)


def _cleanup():
    connection.set_schema_to_public()
    for org in Organization.objects.filter(slug=SLUG):
        org.delete(force_drop=True)


@pytest.fixture
def ctx(transactional_db):
    """Org + owner + one workspace/env + a PUBLISHED survey with 2 responses."""
    owner = _mk_user("archive_owner@example.com")
    _cleanup()
    org = create_organization(name="Archive Org", slug=SLUG, owner=owner)
    connection.set_tenant(org)
    Workspace.objects.all().delete()
    ws = Workspace.objects.create(name="Main WS", slug="ws-main")
    env = Environment.objects.create(workspace=ws, type=EnvType.PRODUCTION)
    survey = Survey.objects.create(
        environment=env, name=NAME, status=SurveyStatus.PUBLISHED,
        questions=QUESTIONS, languages=LANGUAGES, styling={}, endings=[],
    )
    Response.objects.create(survey=survey, finished=True, data={"q1": "a"})
    Response.objects.create(survey=survey, finished=True, data={"q1": "b"})
    yield org, owner, env, survey
    _cleanup()


def _member(org, env, email, access):
    user = _mk_user(email)
    with schema_context(get_public_schema_name()):
        Membership.objects.create(user=user, organization=org, role=OrgRole.MEMBER,
                                  status=MembershipStatus.ACTIVE)
    connection.set_tenant(org)
    team = Team.objects.create(name=f"team-{email}")
    TeamMembership.objects.create(team=team, user_id=user.id)
    WorkspaceTeam.objects.create(team=team, workspace_id=env.workspace_id, access=access)
    return user


def _u(path):
    return f"/{SLUG}{path}"


def _reload(org, survey):
    connection.set_tenant(org)
    return Survey.objects.filter(pk=survey.pk).first()


# --------------------------------------------------------------------------- #
#  Archive                                                                      #
# --------------------------------------------------------------------------- #
def test_archive_hides_pauses_and_keeps_responses(client, ctx):
    org, owner, env, survey = ctx
    client.force_login(owner)
    resp = client.post(_u(f"/surveys/{survey.id}/archive"))
    assert resp.status_code == 302 and "notice=archived" in resp["Location"]

    s = _reload(org, survey)
    assert s.archived_at is not None
    assert s.status == SurveyStatus.PAUSED  # live survey stops collecting (public serves only published)
    assert Response.objects.filter(survey_id=survey.id).count() == 2  # data untouched

    # gone from the default list + dashboard, present under the Archived chip
    assert NAME not in client.get(_u("/surveys")).content.decode()
    assert NAME not in client.get(_u("/")).content.decode()
    archived_html = client.get(_u("/surveys?status=archived")).content.decode()
    assert NAME in archived_html and "Restore" in archived_html


def test_archived_survey_cannot_be_republished(ctx):
    org, owner, env, survey = ctx
    connection.set_tenant(org)
    services.archive_survey(survey=Survey.objects.get(pk=survey.pk))
    s = Survey.objects.get(pk=survey.pk)
    with pytest.raises(services.InvalidStatusTransition):
        services.transition_status(survey=s, target_status=SurveyStatus.PUBLISHED)


def test_restore_returns_survey_paused_not_live(client, ctx):
    org, owner, env, survey = ctx
    client.force_login(owner)
    client.post(_u(f"/surveys/{survey.id}/archive"))
    resp = client.post(_u(f"/surveys/{survey.id}/restore"))
    assert resp.status_code == 302 and "notice=restored" in resp["Location"]
    s = _reload(org, survey)
    assert s.archived_at is None and s.status == SurveyStatus.PAUSED
    assert NAME in client.get(_u("/surveys")).content.decode()


# --------------------------------------------------------------------------- #
#  Permanent delete (only from the archive)                                     #
# --------------------------------------------------------------------------- #
def test_delete_requires_archive_first(client, ctx):
    org, owner, env, survey = ctx
    client.force_login(owner)
    resp = client.post(_u(f"/surveys/{survey.id}/delete"), {"confirm_name": NAME})
    assert resp.status_code == 302 and "delete_needs_archive" in resp["Location"]
    assert _reload(org, survey) is not None


def test_delete_with_responses_needs_exact_name(client, ctx):
    org, owner, env, survey = ctx
    client.force_login(owner)
    client.post(_u(f"/surveys/{survey.id}/archive"))

    for typed in ("", "wrong name"):
        resp = client.post(_u(f"/surveys/{survey.id}/delete"), {"confirm_name": typed})
        assert "confirm_mismatch" in resp["Location"]
        assert _reload(org, survey) is not None

    resp = client.post(_u(f"/surveys/{survey.id}/delete"), {"confirm_name": f"  {NAME} "})
    assert "notice=deleted" in resp["Location"]
    assert _reload(org, survey) is None
    assert Response.objects.filter(survey_id=survey.id).count() == 0  # cascade


def test_delete_empty_archived_survey_needs_no_typing(client, ctx):
    org, owner, env, survey = ctx
    connection.set_tenant(org)
    empty = Survey.objects.create(environment=env, name="Empty", status=SurveyStatus.DRAFT,
                                  questions=[], languages=LANGUAGES)
    client.force_login(owner)
    client.post(_u(f"/surveys/{empty.id}/archive"))
    resp = client.post(_u(f"/surveys/{empty.id}/delete"))
    assert "notice=deleted" in resp["Location"]
    assert _reload(org, empty) is None


# --------------------------------------------------------------------------- #
#  RBAC                                                                         #
# --------------------------------------------------------------------------- #
def test_reader_cannot_archive(client, ctx):
    org, owner, env, survey = ctx
    reader = _member(org, env, "arch_reader@example.com", WorkspaceAccess.READ)
    client.force_login(reader)
    assert client.post(_u(f"/surveys/{survey.id}/archive")).status_code == 403
    assert _reload(org, survey).archived_at is None


def test_writer_can_archive_but_not_delete(client, ctx):
    org, owner, env, survey = ctx
    writer = _member(org, env, "arch_writer@example.com", WorkspaceAccess.WRITE)
    client.force_login(writer)
    assert client.post(_u(f"/surveys/{survey.id}/archive")).status_code == 302
    assert client.post(_u(f"/surveys/{survey.id}/delete"), {"confirm_name": NAME}).status_code == 403
    assert _reload(org, survey) is not None


def test_get_is_not_allowed(client, ctx):
    org, owner, env, survey = ctx
    client.force_login(owner)
    for action in ("archive", "restore", "delete"):
        assert client.get(_u(f"/surveys/{survey.id}/{action}")).status_code == 405
