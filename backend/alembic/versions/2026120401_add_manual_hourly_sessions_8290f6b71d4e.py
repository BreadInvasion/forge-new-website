"""Add manual hourly machine sessions."""

import sqlalchemy as sa
from alembic import op

revision = "8290f6b71d4e"
down_revision = "4a6e2c7d9b10"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("machine_types", sa.Column("manual_hourly", sa.Boolean(), server_default=sa.false(), nullable=False))
    op.create_table(
        "machine_hourly_sessions",
        sa.Column("machine_id", sa.Uuid(), sa.ForeignKey("machines.id"), primary_key=True),
        sa.Column("id", sa.Uuid(), nullable=False, unique=True),
        sa.Column("user_id", sa.Uuid(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("semester_id", sa.Uuid(), sa.ForeignKey("semesters.id", ondelete="SET NULL")),
        sa.Column("started_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("rate", sa.Numeric(10, 5), nullable=False),
    )


def downgrade() -> None:
    op.drop_table("machine_hourly_sessions")
    op.drop_column("machine_types", "manual_hourly")
