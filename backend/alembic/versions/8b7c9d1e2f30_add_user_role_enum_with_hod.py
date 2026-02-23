"""add_user_role_enum_with_hod

Revision ID: 8b7c9d1e2f30
Revises: 3499480444cb
Create Date: 2026-02-23 11:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


# revision identifiers, used by Alembic.
revision: str = "8b7c9d1e2f30"
down_revision: Union[str, None] = "3499480444cb"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()

    if bind.dialect.name == "postgresql":
        user_role_enum = postgresql.ENUM(
            "chairman",
            "hod",
            name="user_role",
            create_type=False,
        )
        user_role_enum.create(bind, checkfirst=True)

    role_enum = sa.Enum("chairman", "hod", name="user_role")

    op.add_column(
        "users",
        sa.Column("role", role_enum, nullable=True, server_default="chairman"),
    )
    op.execute("UPDATE users SET role = 'chairman' WHERE role IS NULL")
    op.alter_column("users", "role", nullable=False, server_default="chairman")


def downgrade() -> None:
    bind = op.get_bind()

    op.drop_column("users", "role")

    if bind.dialect.name == "postgresql":
        user_role_enum = postgresql.ENUM(
            "chairman",
            "hod",
            name="user_role",
            create_type=False,
        )
        user_role_enum.drop(bind, checkfirst=True)
