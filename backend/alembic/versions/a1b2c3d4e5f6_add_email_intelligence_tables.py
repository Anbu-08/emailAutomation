"""add email intelligence tables

Revision ID: a1b2c3d4e5f6
Revises: 3499480444cb
Create Date: 2026-02-23 19:42:00.000000
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision: str = "a1b2c3d4e5f6"
down_revision: Union[str, None] = "8b7c9d1e2f30"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Create enums with IF NOT EXISTS via raw SQL (handles partial migrations)
    op.execute("DO $$ BEGIN CREATE TYPE payment_status AS ENUM ('pending', 'paid', 'overdue'); EXCEPTION WHEN duplicate_object THEN null; END $$;")
    op.execute("DO $$ BEGIN CREATE TYPE task_status AS ENUM ('pending', 'in_progress', 'completed'); EXCEPTION WHEN duplicate_object THEN null; END $$;")
    op.execute("DO $$ BEGIN CREATE TYPE task_priority AS ENUM ('urgent', 'high', 'normal', 'low'); EXCEPTION WHEN duplicate_object THEN null; END $$;")

    payment_status_enum = postgresql.ENUM("pending", "paid", "overdue", name="payment_status", create_type=False)
    task_status_enum = postgresql.ENUM("pending", "in_progress", "completed", name="task_status", create_type=False)
    task_priority_enum = postgresql.ENUM("urgent", "high", "normal", "low", name="task_priority", create_type=False)

    # email_payments table
    op.create_table(
        "email_payments",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("user_id", sa.String(36), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True),
        sa.Column("email_id", sa.String(255), nullable=False),
        sa.Column("email_provider", sa.String(20), nullable=False),
        sa.Column("email_subject", sa.String(500), nullable=False, server_default=""),
        sa.Column("email_from", sa.String(255), nullable=False, server_default=""),
        sa.Column("amount", sa.Float, nullable=True),
        sa.Column("currency", sa.String(10), nullable=False, server_default="INR"),
        sa.Column("due_date", sa.Date, nullable=True),
        sa.Column("payment_to", sa.String(500), nullable=False, server_default=""),
        sa.Column("description", sa.Text, nullable=False, server_default=""),
        sa.Column("status", payment_status_enum, nullable=False, server_default="pending"),
        sa.Column("is_critical_document", sa.Boolean, nullable=False, server_default="false"),
        sa.Column("critical_document_details", sa.Text, nullable=False, server_default=""),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
    )

    # email_tasks table
    op.create_table(
        "email_tasks",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("user_id", sa.String(36), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True),
        sa.Column("email_id", sa.String(255), nullable=False),
        sa.Column("email_provider", sa.String(20), nullable=False),
        sa.Column("email_subject", sa.String(500), nullable=False, server_default=""),
        sa.Column("email_from", sa.String(255), nullable=False, server_default=""),
        sa.Column("title", sa.String(500), nullable=False),
        sa.Column("description", sa.Text, nullable=False, server_default=""),
        sa.Column("due_date", sa.Date, nullable=True),
        sa.Column("priority", task_priority_enum, nullable=False, server_default="normal"),
        sa.Column("status", task_status_enum, nullable=False, server_default="pending"),
        sa.Column("category", sa.String(100), nullable=False, server_default="general"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
    )


def downgrade() -> None:
    op.drop_table("email_tasks")
    op.drop_table("email_payments")

    sa.Enum(name="task_priority").drop(op.get_bind(), checkfirst=True)
    sa.Enum(name="task_status").drop(op.get_bind(), checkfirst=True)
    sa.Enum(name="payment_status").drop(op.get_bind(), checkfirst=True)
