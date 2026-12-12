import os
import subprocess
import sys
from pathlib import Path

import pytest
from alembic.migration import MigrationContext
from alembic.autogenerate import compare_metadata
from sqlalchemy import inspect, text

from app.core.database import Base, create_engine_and_sessionmaker, init_db
from app.models import User


def _migration_state(connection) -> tuple[set[str], str | None, list[object]]:
    inspector = inspect(connection)
    tables = set(inspector.get_table_names())
    context = MigrationContext.configure(
        connection,
        opts={"compare_server_default": True},
    )
    revision = context.get_current_revision()
    differences = compare_metadata(context, Base.metadata)
    return tables, revision, differences


def _sample_user() -> User:
    return User(
        phone_number="+15550000001",
        display_name="Migration Test",
        avatar_color="#2C6BED",
    )


@pytest.mark.asyncio
async def test_fresh_database_is_created_by_initial_migration(tmp_path: Path):
    database_file = tmp_path / "fresh.db"
    engine, _ = create_engine_and_sessionmaker(
        f"sqlite+aiosqlite:///{database_file.as_posix()}"
    )
    try:
        await init_db(engine)
        async with engine.connect() as connection:
            tables, revision, differences = await connection.run_sync(_migration_state)

        assert tables - {"alembic_version"} == set(Base.metadata.tables)
        assert revision == "initial_schema"
        assert differences == []
    finally:
        await engine.dispose()


@pytest.mark.asyncio
async def test_existing_unversioned_database_is_stamped_without_losing_data(
    tmp_path: Path,
):
    database_file = tmp_path / "existing.db"
    engine, session_factory = create_engine_and_sessionmaker(
        f"sqlite+aiosqlite:///{database_file.as_posix()}"
    )
    try:
        async with engine.begin() as connection:
            await connection.run_sync(Base.metadata.create_all)

        async with session_factory() as session:
            session.add(_sample_user())
            await session.commit()

        await init_db(engine)

        async with session_factory() as session:
            users = (await session.scalars(text("SELECT display_name FROM users"))).all()
        async with engine.connect() as connection:
            tables, revision, differences = await connection.run_sync(_migration_state)

        assert users == ["Migration Test"]
        assert tables - {"alembic_version"} == set(Base.metadata.tables)
        assert revision == "initial_schema"
        assert differences == []
    finally:
        await engine.dispose()


@pytest.mark.asyncio
async def test_alembic_cli_baselines_existing_database_without_losing_data(
    tmp_path: Path,
):
    database_file = tmp_path / "cli-existing.db"
    database_url = f"sqlite+aiosqlite:///{database_file.as_posix()}"
    engine, session_factory = create_engine_and_sessionmaker(database_url)
    try:
        async with engine.begin() as connection:
            await connection.run_sync(Base.metadata.create_all)

        async with session_factory() as session:
            session.add(_sample_user())
            await session.commit()
    finally:
        await engine.dispose()

    environment = os.environ.copy()
    environment["DATABASE_URL"] = database_url
    backend_directory = Path(__file__).resolve().parents[1]
    result = subprocess.run(
        [sys.executable, "-m", "alembic", "upgrade", "head"],
        cwd=backend_directory,
        env=environment,
        capture_output=True,
        text=True,
        check=False,
        timeout=30,
    )
    assert result.returncode == 0, f"{result.stdout}\n{result.stderr}"

    engine, session_factory = create_engine_and_sessionmaker(database_url)
    try:
        async with session_factory() as session:
            users = (await session.scalars(text("SELECT display_name FROM users"))).all()
        async with engine.connect() as connection:
            _, revision, _ = await connection.run_sync(_migration_state)

        assert users == ["Migration Test"]
        assert revision == "initial_schema"
    finally:
        await engine.dispose()


@pytest.mark.asyncio
async def test_incomplete_unversioned_database_is_rejected_without_schema_changes(
    tmp_path: Path,
):
    database_file = tmp_path / "partial.db"
    engine, _ = create_engine_and_sessionmaker(
        f"sqlite+aiosqlite:///{database_file.as_posix()}"
    )
    try:
        async with engine.begin() as connection:
            await connection.execute(
                text("CREATE TABLE users (id VARCHAR(36) PRIMARY KEY)")
            )

        with pytest.raises(RuntimeError, match="incomplete or unexpected schema"):
            await init_db(engine)

        async with engine.connect() as connection:
            tables = await connection.run_sync(
                lambda sync_connection: set(inspect(sync_connection).get_table_names())
            )

        assert tables == {"users"}
    finally:
        await engine.dispose()
