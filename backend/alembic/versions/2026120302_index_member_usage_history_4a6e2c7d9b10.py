"""Index member usage history.

Revision ID: 4a6e2c7d9b10
Revises: f7b8c2d4e901
"""

from alembic import op


revision = "4a6e2c7d9b10"
down_revision = "f7b8c2d4e901"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_index(
        "ix_machine_usages_user_id_time_started",
        "machine_usages",
        ["user_id", "time_started"],
    )


def downgrade() -> None:
    op.drop_index("ix_machine_usages_user_id_time_started", table_name="machine_usages")
