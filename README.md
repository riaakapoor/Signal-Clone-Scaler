# Signal Clone

A learning project that recreates common Signal Desktop messaging workflows with
a Next.js frontend and a FastAPI backend. This is an independent clone for
educational use; it is not the Signal service and is not affiliated with Signal.

## Features

- Phone-number registration and login with one-time verification codes, JWT
  access tokens, refresh sessions, logout, and session revocation.
- Editable profile name, username, bio, and avatar.
- User directory search, contacts, blocking, and favorites.
- Direct and group conversations, group member roles, and admin-only group
  management.
- Real-time messages, typing indicators, online presence, delivery/read
  receipts, and unread counts.
- Text and attachment messages, replies, emoji reactions, and disappearing
  messages.
- Conversation pin, mute, and archive preferences.
- Light/dark/system appearance settings, browser notification preferences, and
  responsive desktop/tablet/mobile layouts.

## Technology

| Area | Technologies |
|---|---|
| Frontend | Next.js 15 App Router, React 19, TypeScript, Tailwind CSS, Zustand |
| Frontend tests | Vitest, jsdom |
| Backend | Python 3.11+, FastAPI, Pydantic Settings |
| Persistence | SQLAlchemy 2 async ORM, SQLite, aiosqlite, Alembic |
| Media | Pillow for image handling; uploaded files stored locally |
| API / live updates | REST over HTTP and authenticated WebSockets |

## Project structure

```text
Signal-Clone-Scaler/
├── backend/
│   ├── app/
│   │   ├── core/          # Settings, security, database and dependencies
│   │   ├── models/        # SQLAlchemy table definitions
│   │   ├── routers/       # FastAPI HTTP and WebSocket endpoints
│   │   ├── schemas/       # Pydantic request/response validation
│   │   ├── services/      # Authentication, contacts, chat, groups and storage
│   │   ├── ws/            # WebSocket connection manager
│   │   └── seed_demo_data.py # Additive development-only demo data command
│   ├── docs/              # Database schema and ER diagram
│   ├── migrations/        # Alembic environment and revisions
│   └── tests/             # Backend pytest suite
├── frontend/
│   ├── src/app/           # Next.js routes and global styles
│   ├── src/components/    # Branding, chat, layout, modals and UI
│   ├── src/hooks/         # Reusable React hooks
│   ├── src/lib/           # API clients and shared utilities
│   ├── src/store/         # Zustand authentication, chat and UI state
│   ├── src/types/         # Shared TypeScript types
│   └── tests/unit/        # Vitest unit/component tests
├── .env.example           # Safe local configuration template
└── .gitignore             # Excludes local secrets, databases and generated data
```

The frontend owns presentation and client-side state. Its API modules call the
backend; FastAPI routers validate requests and delegate business operations to
services. SQLAlchemy models define persistence, and Alembic manages schema
versions. WebSocket messages are authenticated and routed through the backend
connection manager.

## Database

SQLite is the default database. From `backend`, the default database path is
`data\signal.db`; uploaded avatars and attachments are stored below
`backend\uploads\`. Startup applies Alembic migrations. The migration workflow
validates an unversioned existing schema before baselining it; it does not
silently replace a mismatched database.

The application has 11 tables:

| Table | Purpose and key relationships |
|---|---|
| `users` | Account, profile, presence and preference data. Parent of sessions, contacts, conversation memberships, messages, receipts, reactions, and hidden-message records. |
| `otp_codes` | Hashed, expiring signup/login codes keyed by phone and purpose. It intentionally has no user foreign key. |
| `sessions` | Refresh-token hashes and device/session metadata; `user_id` references `users`. |
| `contacts` | Directional owner-to-contact relationship and contact preferences; both user IDs reference `users`. |
| `conversations` | Direct/group conversation metadata and creator; `created_by` references `users`. `last_message_id` is a pointer, not a foreign key. |
| `conversation_members` | Join table between `conversations` and `users`; stores role, read position, and per-member conversation preferences. |
| `messages` | Conversation messages and sequence numbers; references a conversation, optional sender, and optional replied-to message. |
| `attachments` | Local-file metadata for a message; references its message and optional uploader. |
| `message_receipts` | Per-message, per-recipient delivery/read timestamps; references `messages` and `users`. |
| `message_reactions` | Per-message, per-user emoji reaction; references `messages` and `users`. |
| `message_hidden` | Per-user hidden-message state; references `messages` and `users`. |

Users and conversations are many-to-many through `conversation_members`.
Conversations contain messages; messages may reply to another message and may
have attachment metadata. Receipts, reactions, and hidden-message state connect
messages to users. Contacts contain two separate user references. The schema
document includes primary keys, foreign keys, constraints, indexes, deletion
behavior, and the complete Mermaid ER diagram:
[backend/docs/database-schema.md](backend/docs/database-schema.md).

### Migration commands

Run these from the `backend` directory after creating the virtual environment:

```powershell
.\.venv\Scripts\alembic.exe upgrade head
```

Do not delete or reset a database containing user data. Back it up before
intentionally applying future schema changes. The test suite uses temporary
databases for migration checks.

## Windows setup and run

Use PowerShell. Install Python 3.11 or newer and Node.js/npm first. Open two
PowerShell terminals in the project root.

### 1. Configure local environment

The example contains placeholders and local defaults, not production
credentials. These commands do not overwrite existing local environment files:

```powershell
if (-not (Test-Path .\backend\.env)) {
    Copy-Item .\.env.example .\backend\.env
}
if (-not (Test-Path .\frontend\.env.local)) {
    Copy-Item .\.env.example .\frontend\.env.local
}
```

The backend reads `backend\.env` (from the backend working directory). The
supported settings and their purpose are:

| Variable | Purpose |
|---|---|
| `ENVIRONMENT` | `development`, `test`, or `production`; development enables mocked OTP responses and the demo seed command. |
| `JWT_SECRET_KEY` | Signs access tokens; the example value is for local development only. Production requires a unique value of at least 32 bytes. |
| `DATABASE_URL` | SQLAlchemy async database URL; defaults to `sqlite+aiosqlite:///./data/signal.db`. |
| `UPLOAD_DIR` | Local avatar and attachment storage directory; defaults to `./uploads`. |
| `MAX_UPLOAD_MB` | Maximum accepted upload size in megabytes. |
| `CORS_ORIGINS` | Comma-separated explicit frontend origins. Keep origins explicit; do not use `*` with credentials. |
| `NEXT_PUBLIC_API_URL` | Frontend REST API base URL, including `/api/v1`. |
| `NEXT_PUBLIC_WS_URL` | Frontend authenticated WebSocket URL. |

Other backend settings, including OTP/session expiry, attempt limits, JWT
algorithm, API prefix, and cookie name, have defaults in
`backend\app\core\config.py`. For production, configure a strong JWT secret,
HTTPS, explicit CORS origins, and suitable database and upload storage. Do not
commit real `.env` files.

### 2. Start the backend

In the first terminal, from the project root:

```powershell
Set-Location .\backend
py -3.11 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\alembic.exe upgrade head
.\.venv\Scripts\uvicorn.exe app.main:app --reload --host 127.0.0.1 --port 8000
```

The API is at `http://127.0.0.1:8000`; interactive API documentation is at
`http://127.0.0.1:8000/docs`. The health endpoint is
`http://127.0.0.1:8000/api/v1/health`.

### 3. Start the frontend

In the second terminal, from the project root:

```powershell
Set-Location .\frontend
npm.cmd ci
npm.cmd run dev
```

Open `http://localhost:3000`. If PowerShell blocks the `npm` script shim, use
`npm.cmd` as shown. The frontend configuration defaults to the backend at
`http://localhost:8000`.

### Optional: test from a phone on the same Wi-Fi

Use the development PC's current LAN IP in place of `<PC-LAN-IP>`. Set
`CORS_ORIGINS` in `backend\.env` to include
`http://<PC-LAN-IP>:3000`, set `NEXT_PUBLIC_API_URL` and `NEXT_PUBLIC_WS_URL` in
`frontend\.env.local` to the backend's LAN address, then restart both servers.
From `backend`, run Uvicorn with `--host 0.0.0.0 --port 8000`; from `frontend`,
run `npm.cmd run dev -- --hostname 0.0.0.0`. Allow those ports through the PC
firewall only on the trusted private network. Do not treat this development
setup as a production deployment.

## Mock OTP and testing with two accounts

The project does **not** send SMS messages. In `ENVIRONMENT=development`, the
OTP request endpoint returns the generated code in its response and logs it to
the backend console. Use that code in the signup/login screen. In other
environments the response does not include a code; an SMS delivery provider is
not configured.

To try messaging locally:

1. Sign up with one unused phone number and a display name in the first browser
   profile.
2. Open the app in a separate browser profile or private window, then sign up
   with a different unused phone number.
3. Use directory search to find the other account, add it as a contact, and
   start a direct conversation; or create a group and add both accounts.
4. Send messages and verify real-time updates, typing/presence, and receipts
   across the two browser profiles.

Both browser profiles connect to the same local backend and SQLite database.
Use made-up test phone numbers; do not enter personal information.

### Optional fictional demo accounts

For a local development database, add deterministic sample users, a direct
conversation, a group conversation, messages, and receipts without replacing
existing records:

```powershell
Set-Location .\backend
.\.venv\Scripts\python.exe -m app.seed_demo_data
```

The command is allowed only with `ENVIRONMENT=development`; it applies pending
migrations first and safely stops if its fixed demo IDs, usernames, or phone
numbers conflict with existing data. It is idempotent and never resets the
database. Sign in through the normal development OTP flow with any of these
fictional numbers; the generated OTP is shown by the development API:

| Display name | Fictional phone | Username |
|---|---|---|
| Alex Demo | `+15550100001` | `demo_alex` |
| Blair Demo | `+15550100002` | `demo_blair` |
| Casey Demo | `+15550100003` | `demo_casey` |

Use separate browser profiles to exercise the two-account workflow.

## API and WebSocket overview

REST endpoints are versioned under `/api/v1`:

- `/auth`: OTP request, signup, login, refresh, logout, and session management.
- `/users`: current profile, avatar, and user-directory search.
- `/contacts`: list, create, update, and remove contacts.
- `/conversations`: direct/group conversation creation, group members,
  preferences, avatars, and disappearing-message settings.
- `/conversations/{id}/messages` and `/messages`: message history, sending,
  attachments, downloads, reactions, read state, and receipt details.
- `/health`: database/application health information.

The authenticated WebSocket is
`ws://localhost:8000/api/v1/ws?token=<access_token>`. It supports `ping`,
`message.send`, `typing.start`, `typing.stop`, `receipt.delivered`,
`receipt.read`, `reaction.set`, and `reaction.remove`. Server events include
`pong`, `message.ack`, `message.new`, `typing.updated`, `receipt.updated`,
`reaction.updated`, `presence.updated`, and `error`. See `/docs` and
`backend/app/routers/ws.py` for request/response details.

## Limitations and security notes

- This is a learning clone, **not an end-to-end encrypted messenger**. Messages
  are not protected by Signal's end-to-end encryption protocol.
- OTP delivery is mocked in development; no SMS provider is integrated.
- Attachments and avatars are stored on the local filesystem, not in cloud
  object storage.
- Voice/video calls, QR device linking, and stories are not implemented.
- SQLite and the local WebSocket manager are intended for local/demo use, not a
  horizontally scaled production deployment.
- Browser notifications depend on browser support and user permission.
- Never use real credentials or sensitive conversations in this demo.

## Tests and verification

Run commands from the respective project directories:

```powershell
# Backend, from backend\
.\.venv\Scripts\python.exe -m pytest

# Frontend, from frontend\
npm.cmd run typecheck
npm.cmd test
npm.cmd run build
```

Latest verified workspace results are refreshed after final validation.

## Screenshots

Screenshots are not included in this workspace yet. Add genuine project
screenshots here before submission if they are available; do not use mockups as
evidence of implemented behavior.

The backend run reported non-blocking Starlette deprecation warnings and an
`aiosqlite` worker/event-loop warning after a test. Vitest reports a Vite
configuration compatibility warning. No tests were skipped.

## Screenshots

No screenshots are currently included in the project. Add genuine screenshots
of the running application here before submission if screenshots are required.
