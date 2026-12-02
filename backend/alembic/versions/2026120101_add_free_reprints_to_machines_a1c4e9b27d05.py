"""Add free reprints to machines

Two columns for one rule.

machines.free_reprint_limit holds how much material a free reprint on that
machine may use, in the machine's own units. NULL means the machine grants no
free reprint at all, which is where every existing machine starts: the limit
is a decision somebody makes per machine, not something to guess at on their
behalf.

machine_usages.reprint_of_id points a reprint at the failed print it was
granted free against. The unique constraint is the policy: a failure can be
made good exactly once, so two submissions racing for the same failure cannot
both win.

Revision ID: a1c4e9b27d05
Revises: 3d9a7c15b204
Create Date: 2026-12-01 00:00:00.000000

"""

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = "a1c4e9b27d05"
down_revision = "3d9a7c15b204"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column(
        "machines",
        sa.Column(
            "free_reprint_limit",
            sa.DECIMAL(precision=15, scale=5),
            nullable=True,
        ),
    )
    op.add_column(
        "machine_usages",
        sa.Column("reprint_of_id", sa.UUID(as_uuid=True), nullable=True),
    )
    op.create_foreign_key(
        "fk_reprint_of",
        "machine_usages",
        "machine_usages",
        ["reprint_of_id"],
        ["id"],
    )
    op.create_unique_constraint(
        "machine_usages_reprint_of_id_key",
        "machine_usages",
        ["reprint_of_id"],
    )


def downgrade():
    op.drop_constraint(
        "machine_usages_reprint_of_id_key", "machine_usages", type_="unique"
    )
    op.drop_constraint("fk_reprint_of", "machine_usages", type_="foreignkey")
    op.drop_column("machine_usages", "reprint_of_id")
    op.drop_column("machines", "free_reprint_limit")
