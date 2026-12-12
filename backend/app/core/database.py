from collections.abc import AsyncGenerator
from pathlib import Path

from sqlalchemy import event, text
from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)
from sqlalchemy.orm import DeclarativeBase
from sqlalchemy.pool import NullPool

from app.core.config import settings


class Base(DeclarativeBase):
    pass


def _ensure_sqlite_parent_dir(database_url: str) -> None:
    if not database_url.startswith("sqlite") or ":memory:" in database_url:
        return
    # Extract filesystem path from sqlite+aiosqlite:///./data/signal.db
    raw_path = database_url.split("///", 1)[-1]
    if raw_path:
        Path(raw_path).parent.mkdir(parents=True, exist_ok=True)


def _configure_sqlite_pragmas(dbapi_connection, _connection_record) -> None:
    cursor = dbapi_connection.cursor()
    cursor.execute("PRAGMA foreign_keys=ON;")
    cursor.execute("PRAGMA journal_mode=WAL;")
    cursor.execute("PRAGMA busy_timeout=5000;")
    cursor.close()


def configure_sqlite_engine(active_engine: AsyncEngine) -> None:
    if active_engine.dialect.name == "sqlite":
        event.listen(
            active_engine.sync_engine,
            "connect",
            _configure_sqlite_pragmas,
        )


def create_engine_and_sessionmaker(
    database_url: str,
) -> tuple[AsyncEngine, async_sessionmaker[AsyncSession]]:
    _ensure_sqlite_parent_dir(database_url)

    kwargs: dict = {
        "echo": False,
        "future": True,
    }

    if database_url.startswith("sqlite"):
        kwargs["connect_args"] = {"check_same_thread": False}

        if ":memory:" not in database_url:
            kwargs["poolclass"] = NullPool
    else:
        kwargs["pool_pre_ping"] = True
        kwargs["pool_recycle"] = 300

    engine = create_async_engine(database_url, **kwargs)
    configure_sqlite_engine(engine)

    session_factory = async_sessionmaker(
        bind=engine,
        class_=AsyncSession,
        expire_on_commit=False,
        autoflush=False,
    )
    return engine, session_factory

engine, AsyncSessionLocal = create_engine_and_sessionmaker(settings.DATABASE_URL)


async def init_db(target_engine: AsyncEngine | None = None) -> None:
    from alembic import command
    from alembic.config import Config

    active_engine = target_engine or engine
    config_path = Path(__file__).resolve().parents[2] / "alembic.ini"
    alembic_config = Config(str(config_path))
    alembic_config.attributes["connection"] = None
    alembic_config.attributes["adopt_existing_schema"] = True

    def upgrade(connection) -> None:
        alembic_config.attributes["connection"] = connection
        command.upgrade(alembic_config, "head")

    async with active_engine.begin() as conn:
        await conn.run_sync(upgrade)


async def close_db(target_engine: AsyncEngine | None = None) -> None:
    active_engine = target_engine or engine
    await active_engine.dispose()


def get_session_factory() -> async_sessionmaker[AsyncSession]:
    return AsyncSessionLocal


async def get_db() -> AsyncGenerator[AsyncSession, None]:
    async with AsyncSessionLocal() as session:
        yield session


async def check_db_health(session: AsyncSession) -> dict[str, str | bool]:
    dialect = session.get_bind().dialect.name

    if dialect == "sqlite":
        fk_res = await session.execute(text("PRAGMA foreign_keys;"))
        wal_res = await session.execute(text("PRAGMA journal_mode;"))

        return {
            "connected": True,
            "foreign_keys": bool(fk_res.scalar()),
            "journal_mode": str(wal_res.scalar() or "").lower(),
        }

    await session.execute(text("SELECT 1"))

    return {
        "connected": True,
        "foreign_keys": True,
        "journal_mode": "not_applicable",
    }