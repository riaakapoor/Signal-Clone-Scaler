from collections.abc import AsyncGenerator
from pathlib import Path

import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.database import create_engine_and_sessionmaker, get_db, get_session_factory, init_db
from app.main import create_app


@pytest_asyncio.fixture
async def test_db_engine(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setattr(settings, "UPLOAD_DIR", tmp_path / "uploads")
    (tmp_path / "uploads" / "avatars").mkdir(parents=True, exist_ok=True)
    (tmp_path / "uploads" / "attachments").mkdir(parents=True, exist_ok=True)
    db_file = tmp_path / "test_signal.db"
    engine, session_factory = create_engine_and_sessionmaker(
        f"sqlite+aiosqlite:///{db_file.as_posix()}"
    )
    await init_db(engine)
    yield engine, session_factory
    await engine.dispose()


@pytest_asyncio.fixture
async def db_session(test_db_engine) -> AsyncGenerator[AsyncSession, None]:
    _engine, session_factory = test_db_engine
    async with session_factory() as session:
        yield session


@pytest_asyncio.fixture
async def client(test_db_engine) -> AsyncGenerator[AsyncClient, None]:
    _engine, session_factory = test_db_engine
    app = create_app(manage_db_lifecycle=False)

    async def override_get_db() -> AsyncGenerator[AsyncSession, None]:
        async with session_factory() as session:
            yield session

    app.dependency_overrides[get_db] = override_get_db
    app.dependency_overrides[get_session_factory] = lambda: session_factory

    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://testserver") as async_client:
        yield async_client


@pytest_asyncio.fixture
async def ws_app(test_db_engine):
    _engine, session_factory = test_db_engine
    app = create_app(manage_db_lifecycle=False)

    async def override_get_db() -> AsyncGenerator[AsyncSession, None]:
        async with session_factory() as session:
            yield session

    app.dependency_overrides[get_db] = override_get_db
    app.dependency_overrides[get_session_factory] = lambda: session_factory
    return app
