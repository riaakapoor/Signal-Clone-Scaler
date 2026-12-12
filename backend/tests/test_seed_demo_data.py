import pytest
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.chat import Conversation, Message, MessageReceipt
from app.models.user import User
from app.seed_demo_data import DEMO_USERS, seed_demo_data


@pytest.mark.asyncio
async def test_demo_seed_is_additive_and_idempotent(db_session: AsyncSession):
    await seed_demo_data(db_session)
    await db_session.commit()

    await seed_demo_data(db_session)
    await db_session.commit()

    assert await db_session.scalar(select(func.count()).select_from(User)) == 3
    assert (
        await db_session.scalar(select(func.count()).select_from(Conversation)) == 2
    )
    assert await db_session.scalar(select(func.count()).select_from(Message)) == 4
    assert (
        await db_session.scalar(select(func.count()).select_from(MessageReceipt)) == 6
    )


@pytest.mark.asyncio
async def test_demo_seed_refuses_to_reuse_an_existing_account(db_session: AsyncSession):
    existing_id = "existing-user"
    existing = User(
        id=existing_id,
        phone_number=DEMO_USERS[0].phone_number,
        display_name="Existing Account",
        avatar_color="#123456",
    )
    db_session.add(existing)
    await db_session.commit()

    with pytest.raises(RuntimeError, match="already used by another account"):
        async with db_session.begin():
            await seed_demo_data(db_session)

    saved_user = await db_session.get(User, existing_id)
    assert saved_user is not None
    assert saved_user.display_name == "Existing Account"
    assert await db_session.scalar(select(func.count()).select_from(User)) == 1
