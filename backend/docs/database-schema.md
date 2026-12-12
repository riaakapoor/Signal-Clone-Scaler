# Database schema and migrations

The backend uses SQLAlchemy models with SQLite. The schema is designed for this
messaging application; Alembic records schema versions and applies changes.

## Migration workflow and data safety

Run commands from the `backend` directory:

```powershell
.\.venv\Scripts\alembic.exe upgrade head
```

The application startup uses the same Alembic upgrade path. A fresh database
receives the initial migration. For an existing database without an Alembic version row, startup validates the
application tables and reflected schema before adopting it. A schema matching
the current models is stamped at the current revision. A complete schema from
the original revision that is missing only the four newer user privacy columns
is stamped at the original revision, then upgraded additively. Incomplete or
unexpected schemas are rejected for manual review; the migration code does not
reset or overwrite user data.

The initial revision's downgrade is intentionally disabled because reversing
it would drop every application table. Before applying future schema changes to
a database containing user data, make and verify a separate backup. Migration
tests create temporary SQLite databases and never use `data/signal.db`.

## Tables

UUID-like string identifiers are used for entity primary keys unless noted.
SQLite enforces the declared foreign keys on application connections.

| Table | Primary key and important columns | Foreign keys and important rules |
|---|---|---|
| `users` | `id`; unique `phone_number`; nullable unique `username`; profile, presence, notification, privacy, theme, and disappearing-message preferences. Phone visibility/discoverability are `everybody` or `nobody`; screen lock/security are saved account preferences. | Check constraints restrict `notification_preview` to `full`, `name_only`, or `none`, and `theme` to `light`, `dark`, or `system`. |
| `otp_codes` | `id`; phone number, hashed code, purpose, attempts, expiry, consumption time | Purpose is checked to be `signup` or `login`. Indexed by `(phone_number, created_at)`. Phone is stored directly; there is no user foreign key. |
| `sessions` | `id`; user, unique refresh-token hash, device details, active/expiry/revocation timestamps | `user_id → users.id ON DELETE CASCADE`. Indexed by `user_id`. |
| `contacts` | `id`; owner, target, optional nickname, blocked/favorite flags | `owner_user_id → users.id` and `contact_user_id → users.id`, both cascading. Unique `(owner_user_id, contact_user_id)`; check prevents self-contact; indexed by owner. Contact relationships are directional. |
| `conversations` | `id`; type, nullable direct-pair key, group metadata, timer, creator, last-message pointer, activity timestamps | `created_by → users.id ON DELETE SET NULL`. Type is checked to be `direct` or `group`; direct-pair key is unique; activity timestamp is indexed. `last_message_id` is not a foreign key. |
| `conversation_members` | Composite key `(conversation_id, user_id)`; role, read sequence, mute/pin/archive settings, join/leave timestamps | Conversation and user foreign keys both cascade. Role is checked to be `admin` or `member`; `(user_id, left_at)` is indexed. This is the many-to-many conversation membership table. |
| `messages` | `id`; conversation sequence, sender, client id, type, body, reply, expiry and deletion timestamps | `conversation_id → conversations.id ON DELETE CASCADE`; `sender_id → users.id ON DELETE SET NULL`; `reply_to_message_id → messages.id ON DELETE SET NULL`. Type is checked; `(conversation_id, seq)` and `(sender_id, client_msg_id)` are unique. Conversation/sequence and non-null expiry are indexed. |
| `attachments` | `id`; nullable message/uploader, original name, storage path, MIME type, size, optional image dimensions | `message_id → messages.id ON DELETE CASCADE`; `uploader_id → users.id ON DELETE SET NULL`. Indexed by message id. The current API attaches one file per message, but the schema does not enforce that limit. |
| `message_receipts` | Composite key `(message_id, recipient_id)`; nullable delivery and read timestamps | Message and recipient foreign keys both cascade. Recipient/delivery/read fields are indexed. |
| `message_reactions` | Composite key `(message_id, user_id)`; emoji and creation time | Message and user foreign keys both cascade. The key permits one current reaction per user per message. |
| `message_hidden` | Composite key `(message_id, user_id)`; hidden timestamp | Message and user foreign keys both cascade. |

## Relationships

- A user has many sessions. Deleting a user cascades to sessions.
- Contacts connect two users through separate owner and target foreign keys.
- Users and conversations are many-to-many through `conversation_members`.
- A conversation has many messages; each message has one conversation and an
  optional sender.
- A message can refer to an earlier message through `reply_to_message_id`.
- Attachments belong to messages when `message_id` is set.
- Receipts and reactions connect messages to users through their composite
  primary keys. `message_hidden` follows the same per-user pattern.
- OTP records are keyed by phone number and are intentionally not linked to a
  user row by foreign key.

## ER diagram

```mermaid
erDiagram
    USERS {
        string id PK
        string phone_number UK
        string username UK
    }
    OTP_CODES {
        string id PK
        string phone_number
        string purpose
    }
    SESSIONS {
        string id PK
        string user_id FK
        string refresh_token_hash UK
    }
    CONTACTS {
        string id PK
        string owner_user_id FK
        string contact_user_id FK
    }
    CONVERSATIONS {
        string id PK
        string created_by FK
        string direct_pair_key UK
    }
    CONVERSATION_MEMBERS {
        string conversation_id PK, FK
        string user_id PK, FK
    }
    MESSAGES {
        string id PK
        string conversation_id FK
        string sender_id FK
        string reply_to_message_id FK
    }
    ATTACHMENTS {
        string id PK
        string message_id FK
        string uploader_id FK
    }
    MESSAGE_RECEIPTS {
        string message_id PK, FK
        string recipient_id PK, FK
    }
    MESSAGE_REACTIONS {
        string message_id PK, FK
        string user_id PK, FK
    }
    MESSAGE_HIDDEN {
        string message_id PK, FK
        string user_id PK, FK
    }

    USERS ||--o{ SESSIONS : owns
    USERS ||--o{ CONTACTS : owner
    USERS ||--o{ CONTACTS : target
    USERS ||--o{ CONVERSATIONS : creates
    USERS ||--o{ CONVERSATION_MEMBERS : joins
    CONVERSATIONS ||--o{ CONVERSATION_MEMBERS : has
    CONVERSATIONS ||--o{ MESSAGES : contains
    USERS o|--o{ MESSAGES : sends
    MESSAGES o|--o{ MESSAGES : replies_to
    MESSAGES o|--o{ ATTACHMENTS : includes
    USERS o|--o{ ATTACHMENTS : uploads
    MESSAGES ||--o{ MESSAGE_RECEIPTS : has
    USERS ||--o{ MESSAGE_RECEIPTS : receives
    MESSAGES ||--o{ MESSAGE_REACTIONS : has
    USERS ||--o{ MESSAGE_REACTIONS : reacts
    MESSAGES ||--o{ MESSAGE_HIDDEN : hidden_for
    USERS ||--o{ MESSAGE_HIDDEN : hides
```
