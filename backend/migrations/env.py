import asyncio
import logging

from alembic import context
from alembic.autogenerate import compare_metadata
from alembic.migration import MigrationContext
from alembic.script import ScriptDirectory
from sqlalchemy import inspect
from sqlalchemy.ext.asyncio import async_engine_from_config
from sqlalchemy.pool import NullPool

from app.core.config import settings
from app.core.database import Base, configure_sqlite_engine

import app.models  # noqa: F401

logger = logging.getLogger("alembic.env")
config = context.config
target_metadata = Base.metadata
BASELINE_REVISION = "initial_schema"
PRIVACY_ADDITION_COLUMNS = {
    "phone_number_visibility",
    "phone_number_discoverability",
    "screen_lock_enabled",
    "screen_security_enabled",
}

config.set_main_option("sqlalchemy.url", settings.DATABASE_URL.replace("%", "%%"))


def _is_upgrade_command() -> bool:
    if config.attributes.get("adopt_existing_schema"):
        return True
    command_options = getattr(config, "cmd_opts", None)
    command_function = getattr(command_options, "cmd", None)
    if isinstance(command_function, tuple) and command_function:
        command_function = command_function[0]
    return getattr(command_function, "__name__", None) == "upgrade"


def _stamp_existing_schema(connection) -> None:
    inspector = inspect(connection)
    existing_tables = set(inspector.get_table_names())
    current_revision = MigrationContext.configure(connection).get_current_revision()
    if current_revision is not None:
        return

    application_tables = existing_tables - {"alembic_version"}
    if not application_tables:
        return

    expected_tables = set(target_metadata.tables)
    if application_tables != expected_tables:
        missing = sorted(expected_tables - application_tables)
        unexpected = sorted(application_tables - expected_tables)
        raise RuntimeError(
            "Cannot migrate an unversioned database with an incomplete or "
            f"unexpected schema. Missing tables: {missing}; unexpected tables: "
            f"{unexpected}. Back up the database and review it before migrating."
        )

    migration_context = MigrationContext.configure(
        connection,
        opts={"compare_server_default": True},
    )
    differences = compare_metadata(migration_context, target_metadata)
    if differences and not _is_pre_privacy_schema(differences):
        raise RuntimeError(
            "Cannot baseline an unversioned database because its schema differs "
            f"from the current models: {differences}. Back up the database and "
            "review it before migrating."
        )

    baseline_revision = (
        BASELINE_REVISION if differences else ScriptDirectory.from_config(config).get_current_head()
    )
    migration_context.stamp(
        ScriptDirectory.from_config(config),
        baseline_revision,
    )
    logger.info("Validated and baselined the existing application schema at %s.", baseline_revision)


def _is_pre_privacy_schema(differences: list[object]) -> bool:
    if len(differences) != len(PRIVACY_ADDITION_COLUMNS):
        return False

    missing_columns: set[str] = set()
    for difference in differences:
        if (
            not isinstance(difference, tuple)
            or len(difference) < 4
            or difference[0] != "add_column"
            or difference[2] != "users"
        ):
            return False
        column = difference[3]
        column_name = getattr(column, "name", None)
        if column_name not in PRIVACY_ADDITION_COLUMNS:
            return False
        missing_columns.add(column_name)

    return missing_columns == PRIVACY_ADDITION_COLUMNS


def run_migrations(connection) -> None:
    if _is_upgrade_command():
        _stamp_existing_schema(connection)
    context.configure(
        connection=connection,
        target_metadata=target_metadata,
        compare_server_default=True,
    )

    with context.begin_transaction():
        context.run_migrations()


def run_migrations_offline() -> None:
    context.configure(
        url=settings.DATABASE_URL,
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
    )

    with context.begin_transaction():
        context.run_migrations()


async def run_async_migrations() -> None:
    connectable = async_engine_from_config(
        config.get_section(config.config_ini_section, {}),
        prefix="sqlalchemy.",
        poolclass=NullPool,
    )
    configure_sqlite_engine(connectable)

    async with connectable.begin() as connection:
        await connection.run_sync(run_migrations)

    await connectable.dispose()


def run_migrations_online() -> None:
    existing_connection = config.attributes.get("connection")
    if existing_connection is not None:
        run_migrations(existing_connection)
    else:
        asyncio.run(run_async_migrations())


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
