"""Add per-user phone and screen preference settings.

Revision ID: add_user_privacy
Revises: initial_schema
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "add_user_privacy"
down_revision: Union[str, Sequence[str], None] = "initial_schema"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "users",
        sa.Column(
            "phone_number_visibility",
            sa.String(length=16),
            nullable=False,
            server_default=sa.text("'everybody'"),
        ),
    )
    op.add_column(
        "users",
        sa.Column(
            "phone_number_discoverability",
            sa.String(length=16),
            nullable=False,
            server_default=sa.text("'everybody'"),
        ),
    )
    op.add_column(
        "users",
        sa.Column(
            "screen_lock_enabled",
            sa.Boolean(),
            nullable=False,
            server_default=sa.false(),
        ),
    )
    op.add_column(
        "users",
        sa.Column(
            "screen_security_enabled",
            sa.Boolean(),
            nullable=False,
            server_default=sa.false(),
        ),
    )


def downgrade() -> None:
    op.drop_column("users", "screen_security_enabled")
    op.drop_column("users", "screen_lock_enabled")
    op.drop_column("users", "phone_number_discoverability")
    op.drop_column("users", "phone_number_visibility")
