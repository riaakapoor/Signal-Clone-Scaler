import asyncio
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.database import AsyncSessionLocal, close_db, init_db
from app.models.chat import Conversation, ConversationMember, Message, MessageReceipt
from app.models.user import User


@dataclass(frozen=True)
class DemoUser:
    id: str
    phone_number: str
    username: str
    display_name: str
    avatar_color: str


@dataclass(frozen=True)
class DemoMessage:
    id: str
    conversation_id: str
    seq: int
    sender_id: str
    body: str


DEMO_USERS = (
    DemoUser(
        id="d0000000-0000-4000-8000-000000000001",
        phone_number="+15550100001",
        username="demo_alex",
        display_name="Alex Demo",
        avatar_color="#2C6BED",
    ),
    DemoUser(
        id="d0000000-0000-4000-8000-000000000002",
        phone_number="+15550100002",
        username="demo_blair",
        display_name="Blair Demo",
        avatar_color="#0D9488",
    ),
    DemoUser(
        id="d0000000-0000-4000-8000-000000000003",
        phone_number="+15550100003",
        username="demo_casey",
        display_name="Casey Demo",
        avatar_color="#A855F7",
    ),
)

DIRECT_CONVERSATION_ID = "d0000000-0000-4000-8000-000000000011"
GROUP_CONVERSATION_ID = "d0000000-0000-4000-8000-000000000012"

DEMO_MESSAGES = (
    DemoMessage(
        id="d0000000-0000-4000-8000-000000000101",
        conversation_id=DIRECT_CONVERSATION_ID,
        seq=1,
        sender_id=DEMO_USERS[0].id,
        body="Hi Blair! This is a local demo conversation.",
    ),
    DemoMessage(
        id="d0000000-0000-4000-8000-000000000102",
        conversation_id=DIRECT_CONVERSATION_ID,
        seq=2,
        sender_id=DEMO_USERS[1].id,
        body="Hi Alex. The demo accounts are ready to try.",
    ),
    DemoMessage(
        id="d0000000-0000-4000-8000-000000000103",
        conversation_id=GROUP_CONVERSATION_ID,
        seq=1,
        sender_id=DEMO_USERS[0].id,
        body="Welcome to the Demo Group.",
    ),
    DemoMessage(
        id="d0000000-0000-4000-8000-000000000104",
        conversation_id=GROUP_CONVERSATION_ID,
        seq=2,
        sender_id=DEMO_USERS[2].id,
        body="Thanks! This group is for local development.",
    ),
)


async def _ensure_users(db: AsyncSession) -> None:
    missing_users: list[DemoUser] = []

    for demo_user in DEMO_USERS:
        by_id = await db.get(User, demo_user.id)
        by_phone = await db.scalar(
            select(User).where(User.phone_number == demo_user.phone_number)
        )
        by_username = await db.scalar(
            select(User).where(User.username == demo_user.username)
        )

        if by_id is not None:
            if by_id.phone_number != demo_user.phone_number:
                raise RuntimeError(
                    "A demo user ID is already used by different account data."
                )
            if by_phone is not None and by_phone.id != by_id.id:
                raise RuntimeError(
                    "A demo phone number is already used by another account."
                )
            if by_username is not None and by_username.id != by_id.id:
                raise RuntimeError(
                    "A demo username is already used by another account."
                )
        elif by_phone is not None or by_username is not None:
            raise RuntimeError(
                "A demo phone number or username is already used by another "
                "account; no existing data will be changed."
            )
        else:
            missing_users.append(demo_user)

    for demo_user in missing_users:
        user = User(
            id=demo_user.id,
            phone_number=demo_user.phone_number,
            username=demo_user.username,
            display_name=demo_user.display_name,
            avatar_color=demo_user.avatar_color,
        )
        db.add(user)

    await db.flush()


async def _ensure_conversation(
    db: AsyncSession,
    *,
    conversation_id: str,
    conversation_type: str,
    title: str | None,
    created_by: str,
    direct_pair_key: str | None = None,
    last_message_id: str,
) -> Conversation:
    existing = await db.get(Conversation, conversation_id)
    if existing is not None:
        if (
            existing.type != conversation_type
            or existing.direct_pair_key != direct_pair_key
        ):
            raise RuntimeError(
                "A demo conversation ID is already used by different data."
            )
        return existing

    if direct_pair_key is not None:
        pair_match = await db.scalar(
            select(Conversation).where(
                Conversation.direct_pair_key == direct_pair_key
            )
        )
        if pair_match is not None:
            raise RuntimeError(
                "The demo direct-conversation pair already exists under another "
                "conversation ID; no data was changed."
            )

    conversation = Conversation(
        id=conversation_id,
        type=conversation_type,
        direct_pair_key=direct_pair_key,
        title=title,
        created_by=created_by,
        last_message_id=last_message_id,
    )
    db.add(conversation)
    await db.flush()
    return conversation


async def _ensure_member(
    db: AsyncSession,
    conversation_id: str,
    user_id: str,
    role: str,
) -> None:
    if await db.get(ConversationMember, (conversation_id, user_id)) is None:
        db.add(
            ConversationMember(
                conversation_id=conversation_id,
                user_id=user_id,
                role=role,
            )
        )


async def _ensure_message(
    db: AsyncSession,
    message: DemoMessage,
    created_at: datetime,
) -> None:
    existing = await db.get(Message, message.id)
    if existing is not None:
        if (
            existing.conversation_id != message.conversation_id
            or existing.seq != message.seq
            or existing.sender_id != message.sender_id
            or existing.body != message.body
        ):
            raise RuntimeError("A demo message ID is already used by different data.")
        return

    sequence_match = await db.scalar(
        select(Message).where(
            Message.conversation_id == message.conversation_id,
            Message.seq == message.seq,
        )
    )
    if sequence_match is not None:
        raise RuntimeError(
            "A demo message sequence is already used by different data."
        )

    db.add(
        Message(
            id=message.id,
            conversation_id=message.conversation_id,
            seq=message.seq,
            sender_id=message.sender_id,
            message_type="text",
            body=message.body,
            created_at=created_at,
        )
    )
    await db.flush()


async def _ensure_receipt(
    db: AsyncSession,
    message_id: str,
    recipient_id: str,
    delivered_at: datetime,
    read_at: datetime | None,
) -> None:
    if await db.get(MessageReceipt, (message_id, recipient_id)) is None:
        db.add(
            MessageReceipt(
                message_id=message_id,
                recipient_id=recipient_id,
                delivered_at=delivered_at,
                read_at=read_at,
            )
        )


async def seed_demo_data(db: AsyncSession) -> None:
    """Add the fixed development examples without replacing existing records."""
    await _ensure_users(db)
    user_ids = [user.id for user in DEMO_USERS]
    direct_pair_key = ":".join(sorted(user_ids[:2]))
    now = datetime.now(timezone.utc)

    await _ensure_conversation(
        db,
        conversation_id=DIRECT_CONVERSATION_ID,
        conversation_type="direct",
        title=None,
        created_by=user_ids[0],
        direct_pair_key=direct_pair_key,
        last_message_id=DEMO_MESSAGES[1].id,
    )
    await _ensure_conversation(
        db,
        conversation_id=GROUP_CONVERSATION_ID,
        conversation_type="group",
        title="Demo Group",
        created_by=user_ids[0],
        last_message_id=DEMO_MESSAGES[3].id,
    )

    for user_id in user_ids[:2]:
        await _ensure_member(db, DIRECT_CONVERSATION_ID, user_id, "member")
    for user_id, role in (
        (user_ids[0], "admin"),
        (user_ids[1], "member"),
        (user_ids[2], "member"),
    ):
        await _ensure_member(db, GROUP_CONVERSATION_ID, user_id, role)

    await db.flush()
    message_times: dict[str, datetime] = {}
    for index, message in enumerate(DEMO_MESSAGES):
        created_at = now + timedelta(seconds=index)
        await _ensure_message(db, message, created_at)
        message_times[message.id] = created_at

    for message in DEMO_MESSAGES:
        recipients = (
            [user_id for user_id in user_ids[:2] if user_id != message.sender_id]
            if message.conversation_id == DIRECT_CONVERSATION_ID
            else [user_id for user_id in user_ids if user_id != message.sender_id]
        )
        for recipient_id in recipients:
            delivered_at = message_times[message.id] + timedelta(seconds=1)
            read_at = (
                delivered_at + timedelta(seconds=1)
                if message.seq == 1
                else None
            )
            await _ensure_receipt(
                db,
                message.id,
                recipient_id,
                delivered_at,
                read_at,
            )


async def main() -> None:
    if settings.ENVIRONMENT != "development":
        raise RuntimeError(
            "Demo seed data can only be added when ENVIRONMENT=development."
        )

    try:
        await init_db()
        async with AsyncSessionLocal.begin() as db:
            await seed_demo_data(db)
    finally:
        await close_db()

    print("Demo users, conversations, messages, and receipts are ready.")


if __name__ == "__main__":
    asyncio.run(main())
