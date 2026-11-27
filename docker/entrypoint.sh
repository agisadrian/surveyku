#!/bin/sh
# Surveyku container entrypoint: migrate the shared schema AND every organization's tenant
# schema, ensure a demo org exists, then serve. The db service is gated by a healthcheck in docker-compose, so Postgres is
# ready by the time this runs.
set -e

echo "==> Applying shared (public) migrations..."
python manage.py migrate_schemas --shared

# Survey data (surveys, responses, ...) lives in TENANT schemas (one per organization), which
# `--shared` does NOT touch. Without this step a new migration (e.g. surveys.archived_at) is
# never applied to existing organizations and pages fail with "column ... does not exist".
echo "==> Applying tenant (per-organization) migrations..."
python manage.py migrate_schemas --tenant

echo "==> Ensuring the 'demo' organization exists..."
python manage.py create_demo_tenant || true

echo "==> Starting Surveyku on http://0.0.0.0:8000 ..."
exec python manage.py runserver 0.0.0.0:8000
