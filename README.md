<h1 align="center">Surveyku</h1>

<p align="center">
  <b>The open-source, self-hosted survey platform.</b><br>
  A Typeform / Formbricks alternative you fully own — visual builder, conditional logic,
  analytics, contacts &amp; segments, teams &amp; RBAC. No seat limits, no paywalled features.
</p>

<p align="center">
  <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-1d4ed8.svg"></a>
  <img alt="Python 3.11+" src="https://img.shields.io/badge/python-3.11%2B-3776ab.svg">
  <img alt="Django 5.1" src="https://img.shields.io/badge/Django-5.1-092e20.svg">
  <img alt="React 18" src="https://img.shields.io/badge/React-18-149eca.svg">
  <a href="https://github.com/agisadrian/surveyku/stargazers"><img alt="GitHub stars" src="https://img.shields.io/github/stars/agisadrian/surveyku?style=social"></a>
</p>

<p align="center">
  <img src="docs/screenshots/builder-demo.gif" alt="Building a survey in Surveyku — add questions and see a live preview" width="820"><br>
  <sub><b>Build</b> — add questions from the palette and watch the live preview.</sub>
</p>

<p align="center">
  <img src="docs/screenshots/runtime-demo.gif" alt="Answering a survey in Surveyku — type, rate, and submit" width="640"><br>
  <sub><b>Answer</b> — what respondents see when they take your survey.</sub>
</p>

**Surveyku** is a self-hosted, multi-tenant survey & experience-management platform built with
Django and React. Create surveys with a visual builder, share them as links (or embed them on your
site/app), branch with conditional logic, collect and analyze responses, and manage contacts,
segments, teams, and roles — all from a single, fully-owned, open-source codebase.

It's a self-hosted alternative to proprietary survey SaaS: features that are usually paywalled
(Teams & RBAC, Contacts/Segments, webhooks, API keys, white-label) are first-class here.

> 📊 See how it stacks up: [Surveyku vs Typeform vs Formbricks](docs/comparison.md).

## Screenshots

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/dashboard.png" alt="Dashboard"><br><sub><b>Dashboard</b> — active surveys, responses, completion rate & NPS at a glance.</sub></td>
    <td width="50%"><img src="docs/screenshots/results.png" alt="Results & analytics"><br><sub><b>Results & analytics</b> — completion funnel, drop-off, and response trends.</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/builder.png" alt="Survey builder"><br><sub><b>Survey builder</b> — 16 question types, settings, and a live preview.</sub></td>
    <td width="50%"><img src="docs/screenshots/runtime.png" alt="Public survey runtime"><br><sub><b>Public survey</b> — what respondents see (shareable link or embed).</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/contacts.png" alt="Contacts & segments"><br><sub><b>Contacts & segments</b> — typed attributes, dynamic segments, PII masking.</sub></td>
    <td width="50%"><img src="docs/screenshots/surveys.png" alt="Surveys list"><br><sub><b>Surveys</b> — manage forms, track responses, filter by status.</sub></td>
  </tr>
</table>

> Screenshots/GIFs can be regenerated against any running instance with the scripts in
> [`scripts/`](scripts/) (`npm run capture` and `npm run gif`). If you change the theme, regenerate them.

## Features

### Survey builder

- **16 question types** — open text, single select, multi select, picture choice, rating, NPS, CTA,
  consent, date, file upload\*, matrix, ranking, number, contact info, address, schedule meeting —
  plus **hidden fields** captured from URL query parameters.
- **Live preview**, welcome card, and custom **ending screens** (end screen or redirect).
- **Pages** and **blocks** — group questions into pages, and randomize question order inside a block.
- **Recall / piping** — reuse earlier answers, hidden fields, and variables in question text.
- **Multi-language authoring** with a per-survey default language.
- **Styling & theming** — brand color, backgrounds, logo, card layout; per survey or workspace-wide.
- **Templates gallery** — 23 ready-made surveys (NPS, CSAT, CES, product-market fit, churn, eNPS,
  lead qualification, event feedback, and more).

### Conditional logic

Logic lives on each question and is edited in the builder's **Logic** tab — visually (rule cards
plus a **flow map**) or as **plain text**, one rule per line:

```text
Q2 = C1 => Hide Q4, Hide Q5
Q1 = C1 AND Q3 >= 4 => Jump Q8
Q5 answered => End
```

- **Conditions** — comparisons, `in`, `contains`, `includes all/any/only`, `before/after`,
  `answered/skipped`, etc., joined with `AND` / `OR`.
- **Actions** — `Jump`, `Hide`/`Skip`, **`Show`** (a question stays hidden until its condition is
  met), `Require`, `End`, and `calculate` (change a **variable**).
- **Variables** — number or text values you update as the respondent progresses, readable in recall
  and in conditions.
- **Back up and restore** a survey's logic from inside the builder.
- The same logic engine runs in the browser (TypeScript) and on the server (Python), kept in
  lock-step by a shared fixture corpus.

### Share & collect

- **Link, QR code, `<iframe>` embed, social share links**, and **email**.
- **Personal links** — mint a unique link per contact (download as CSV), optionally single-use.
- **Website & app surveys** — an embeddable **JavaScript widget** triggered by your own events,
  with display limits, display percentage, and a workspace-wide recontact cooldown.
- **Response quotas** and **auto-close** (by date or by response cap).
- **Follow-up emails** sent when a response matches a condition.

### Responses & analytics

- Response **table** and per-response **detail**, with **tags** and **filters**.
- **Export** to CSV or JSON (PII-masked).
- Results page with completion funnel, drop-off, NPS/rating summaries, and responses over time.

### Survey lifecycle

- Draft → Published → Paused → Closed.
- **Archive** a survey to hide it and stop collecting (data is kept), **restore** it later, or
  **permanently delete** it from the archive — with a typed-name confirmation when it has responses.

### Contacts & segments

- Typed contact attributes, **CSV import** with de-duplication, and **PII masking**.
- **Dynamic segments** with a live-preview filter builder.

### Teams, security & platform

- **Teams & RBAC** — organizations with owner/admin/member roles plus workspace-level teams with
  read/write/manage access; default-deny enforcement throughout.
- **Multi-tenancy** — schema-per-organization isolation via `django-tenants`, path-based routing
  (`/<org-slug>/…`).
- **Webhooks** (signed; `survey.published`, `survey.closed`, `response.created`,
  `response.finished`), **API keys**, **audit log**, **Slack** integration, and global search.
- Rate-limited public endpoints.

\* See [Known limitations](#known-limitations).

## Known limitations

Surveyku is young. Things that are **not finished yet**:

- **File upload question** — the field renders, but the upload endpoint isn't wired up, so no file is
  stored and a _required_ file-upload question can't be completed. Avoid it for now.
- **Integrations** — Google Sheets, Airtable and Notion appear as read-only cards (no connect button).
  Zapier, Make and n8n already work through the generic **Webhooks** integration.
- **Dashboard language** — the admin UI is English only (survey content can be multi-language).
- **Segment filter on the responses API** isn't implemented yet.
- **Production hardening** — the bundled Docker image runs Django's development server and there's no
  dedicated production settings module yet; see [Production notes](#production-notes).
- **Uploaded media** (e.g. profile avatars) is stored on the container's local disk.

## Tech stack

- **Backend:** Python 3.11+ (developed on 3.13), Django 5.1, Django REST Framework, `django-tenants`
  (schema-per-tenant), PostgreSQL, Redis + Celery.
- **Frontend:** server-rendered HTMX + Alpine + Tailwind shell, with **React islands** (the survey
  builder, the public runtime, and the embeddable widget) bundled by Vite via `django-vite`.
- **Survey logic** is defined as JSON validated against a frozen schema and evaluated by twin
  TypeScript (runtime) and Python (server) engines kept in lock-step by a shared fixture corpus.

> PostgreSQL is **required** — `django-tenants` uses schema-per-tenant and does not support SQLite.

---

## Quick start

Get the code first:

```bash
git clone https://github.com/agisadrian/surveyku.git
cd surveyku
```

Then pick one way to run it.

### Option A — Everything with Docker (fastest)

Requires only **Docker**. One command builds the app (including the React bundles and CSS), starts
PostgreSQL + Redis, applies the shared **and** per-organization migrations, creates a `demo`
organization, and serves the app:

```bash
docker compose --profile app up --build
```

When you see `Starting Surveyku`, open **http://127.0.0.1:8000**. Create an account at
**/auth/signup** — since dev uses the console email backend, the verification link is printed in
the `web` container's logs (`docker compose logs -f web`); open it to verify, then log in.

Stop with `docker compose --profile app down` (add `-v` to also wipe the database volume — this
**deletes your data**).

> This image runs Django's dev server for a zero-config quickstart. For production, see
> [Production notes](#production-notes).

### Option B — Run manually (recommended for development)

Requires **Docker** (just for PostgreSQL + Redis), **Python 3.11+**, and **Node 18+**.

#### 1. Start PostgreSQL + Redis (Docker)

```bash
docker compose up -d        # postgres:16 on :5432, redis:7 on :6379
```

(If you prefer your own Postgres/Redis, skip this and point `DATABASE_URL` / `CELERY_BROKER_URL` at
them instead.)

#### 2. Configure the environment

```bash
cp .env.example .env        # then edit if your DB/Redis/host differ
```

See [Configuration](#configuration) for every variable. The defaults in `.env.example` match the
`docker-compose.yml` services, so for local development you can usually leave it as-is.

#### 3. Install Python dependencies

```bash
python3 -m venv .venv
source .venv/bin/activate           # Windows: .venv\Scripts\activate
pip install -r requirements/dev.txt
```

#### 4. Migrate the database

```bash
python manage.py migrate_schemas --shared      # public (shared) schema
python manage.py create_demo_tenant            # creates a "demo" organization + its schema
```

`create_demo_tenant` accepts `--slug` / `--name` (e.g. `--slug acme --name "Acme Inc"`).

After you pull an update that adds migrations, apply them to **every organization's schema** too:

```bash
python manage.py migrate_schemas --shared
python manage.py migrate_schemas --tenant
```

#### 5. Build the frontend (React islands)

```bash
cd frontend
npm install
npm run build                       # builds the builder + runtime + widget bundles into dist/
cd ..
```

For frontend development with hot-reload instead: set `DJANGO_VITE_DEV_MODE=True` in `.env` and run
`npm run dev` in `frontend/` alongside the Django server.

#### 6. Run the server

```bash
python manage.py runserver          # http://127.0.0.1:8000
```

Now:

- Visit **http://127.0.0.1:8000/** → it redirects to the login page.
- Create an account at **/auth/signup**. In development the email backend is the **console**, so the
  verification link is printed to the terminal running the server — open it to verify, then log in.
- After login you land in the app for your organization at **/<org-slug>/**.

#### 7. (Optional) Background worker

The dev settings run Celery tasks **synchronously** (`CELERY_TASK_ALWAYS_EAGER=True`), so you don't
need a worker for local use. To run tasks for real (e.g. follow-up emails):

```bash
celery -A config worker -l info
```

---

## Configuration

Settings are read from environment variables (and an optional `.env` file) via `django-environ`, in
`config/settings/`. A starter `.env.example` is checked in — copy it to `.env`. The app boots with
safe defaults even if a variable is unset.

| Variable                   | Default                                                      | Description                                                                   |
| -------------------------- | ------------------------------------------------------------ | ----------------------------------------------------------------------------- |
| `DJANGO_SETTINGS_MODULE`   | `config.settings.dev`                                        | Settings module. Use `config.settings.dev` for local dev.                     |
| `SECRET_KEY`               | `dev-insecure-change-me`                                     | Django secret key. **Set a real one in production.**                          |
| `DEBUG`                    | `False` (dev settings default `True`)                        | Debug mode. Keep `False` in production.                                       |
| `ALLOWED_HOSTS`            | empty (dev: `localhost,127.0.0.1,.localhost`)                | Comma-separated allowed hosts. Required in production.                        |
| `BASE_DOMAIN`              | `localhost`                                                  | Base host that organizations are served under.                                |
| `DATABASE_URL`             | `postgres://opensurvey:opensurvey@localhost:5432/opensurvey` | PostgreSQL connection (required; no SQLite).                                  |
| `CELERY_BROKER_URL`        | `redis://localhost:6379/1`                                   | Redis broker for Celery.                                                      |
| `CELERY_RESULT_BACKEND`    | `redis://localhost:6379/2`                                   | Celery result backend.                                                        |
| `CELERY_TASK_ALWAYS_EAGER` | `True` (dev)                                                 | Run tasks synchronously (no worker needed) — set `False` in production.       |
| `PUBLIC_BASE_URL`          | dev: `http://127.0.0.1:8011`                                 | Absolute base URL used in outgoing email links. Set to your real URL.         |
| `MEDIA_URL` / `MEDIA_ROOT` | `/media/` · `<repo>/media`                                   | Where uploaded media (e.g. profile avatars) is served/stored.                 |
| `DJANGO_VITE_DEV_MODE`     | `False`                                                      | `True` proxies to the Vite dev server (HMR); `False` uses the built manifest. |

### Email (SMTP)

Email is **provider-agnostic** and read from the environment. With no SMTP configured, Surveyku
uses Django's **console backend** (emails print to stdout — perfect for local dev, zero setup).

| Variable                          | Default                 | Description                                                       |
| --------------------------------- | ----------------------- | ----------------------------------------------------------------- |
| `EMAIL_HOST`                      | empty → console backend | SMTP host. Set this to enable real sending.                       |
| `EMAIL_PORT`                      | `587`                   | SMTP port.                                                        |
| `EMAIL_HOST_USER`                 | empty                   | SMTP username.                                                    |
| `EMAIL_HOST_PASSWORD`             | empty                   | SMTP password.                                                    |
| `EMAIL_USE_TLS` / `EMAIL_USE_SSL` | `True` / `False`        | TLS / SSL.                                                        |
| `DEFAULT_FROM_EMAIL`              | `no-reply@example.com`  | Default "from" address.                                           |
| `POSTMARK_SERVER_TOKEN`           | empty                   | Optional convenience: pre-fills Postmark's SMTP host/credentials. |

> Note: the checked-in `.env.example` predates the SMTP variables above — add them to your `.env`
> if you need real email. Any standard SMTP provider works; Postmark is not required.

---

## Running tests

```bash
docker compose up -d                 # PostgreSQL must be running (tests use real schemas)
source .venv/bin/activate
python -m pytest                     # backend suite (850+ tests)

cd frontend && npm test              # frontend (vitest)
```

End-to-end tests (Playwright) live in [`e2e/`](e2e/README.md).

Lint: `ruff check .`

---

## How multi-tenancy works

Each organization gets its own PostgreSQL schema (`django-tenants`). The tenant is resolved from the
**first URL path segment** against the organization slug — `/<org-slug>/...` — by a small custom
middleware (`apps/common/middleware.py`). Shared data (users, organizations, memberships) lives in
the `public` schema; everything else (surveys, responses, contacts, …) lives per-organization.
Because Postgres forbids cross-schema foreign keys, tenant tables store the user's UUID as a plain
column and resolve it against the public schema in Python.

Because survey data lives in the **tenant** schemas, a new migration must be applied to every
organization (`migrate_schemas --tenant`) — the Docker entrypoint does this on every start.

## Project layout

```
config/        Django project: settings (base/dev/ci), URL confs (public + tenant), Celery, WSGI/ASGI
apps/          Django apps — accounts, organizations (public schema); workspaces, teams, surveys,
               responses, contacts, segments, actions, integrations, webhooks, followups, audit, … (tenant schemas)
frontend/      Vite + React islands (builder, runtime, widget) + the shared TS logic engine
templates/     HTMX + Alpine + Tailwind server-rendered shell, auth pages, admin pages
tests/         pytest suite (+ the shared TS/Python logic fixture corpus)
e2e/           Playwright end-to-end tests
contracts/     Frozen interface contracts (OpenAPI, survey/logic JSON schema)
docker-compose.yml   PostgreSQL + Redis for local development (and the optional full app)
```

---

## Production notes

The defaults are tuned for local development. Before deploying:

- Set a strong `SECRET_KEY`, `DEBUG=False`, and an explicit `ALLOWED_HOSTS`.
- Configure real SMTP (`EMAIL_HOST`, …) and a correct `PUBLIC_BASE_URL`.
- Run Celery with a real broker (`CELERY_TASK_ALWAYS_EAGER=False` + a worker process).
- Don't use the bundled Docker entrypoint as-is: it starts Django's dev server. Serve behind a real
  WSGI server (e.g. gunicorn) and a reverse proxy with HTTPS.
- Serve `MEDIA_ROOT` via your web server or object storage rather than Django, and mount it on a
  persistent volume so uploads survive container rebuilds.
- Run `python manage.py collectstatic` and `python manage.py check --deploy`.

## License

Released under the **MIT License** — use it for anything, commercial or otherwise. See
[`LICENSE`](LICENSE).

## Contributing

Issues and pull requests are welcome. Please run `ruff check .`, the pytest suite, and the frontend
build before submitting.
