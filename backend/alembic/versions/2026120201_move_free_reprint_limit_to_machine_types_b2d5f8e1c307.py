"""Move the free reprint limit from machines to machine types

The limit started out on each machine, which put it in a different place from
the rule that reads it. Eligibility was always decided per type: a print that
failed on one Prusa can be claimed on another, because the first may be busy
or out of service and that should not cost the member their reprint. A limit
per machine therefore let two machines a member may freely choose between
cover different amounts, with nothing to say which they would get.

So the column moves to machine_types, where the rest of that kind of
machine's terms already live beside it -- cost_per_hour and the resource slots
that decide the units the limit is read in.

Existing limits are carried over rather than dropped. Where several machines
of one type disagree, the smallest is kept: it is the only choice that cannot
grant a member more than somebody had already approved for the machine they
were standing at.

Revision ID: b2d5f8e1c307
Revises: e7b36c0a4f18
Create Date: 2026-12-02 00:00:00.000000

"""

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = "b2d5f8e1c307"
down_revision = "e7b36c0a4f18"
branch_labels = None
depends_on = None


def _columns(table: str) -> set[str]:
    return {column["name"] for column in sa.inspect(op.get_bind()).get_columns(table)}


def upgrade() -> None:
    if "free_reprint_limit" not in _columns("machine_types"):
        op.add_column(
            "machine_types",
            sa.Column("free_reprint_limit", sa.DECIMAL(precision=15, scale=5), nullable=True),
        )

    # Carry over whatever was set per machine before dropping it. The smallest
    # limit among a type's machines wins, so the move cannot widen what any
    # machine already offered.
    if "free_reprint_limit" in _columns("machines"):
        op.execute(
            """
            UPDATE machine_types
            SET free_reprint_limit = source.smallest
            FROM (
                SELECT type_id, MIN(free_reprint_limit) AS smallest
                FROM machines
                WHERE free_reprint_limit IS NOT NULL
                GROUP BY type_id
            ) AS source
            WHERE machine_types.id = source.type_id
              AND machine_types.free_reprint_limit IS NULL
            """
        )
        op.drop_column("machines", "free_reprint_limit")


def downgrade() -> None:
    if "free_reprint_limit" not in _columns("machines"):
        op.add_column(
            "machines",
            sa.Column("free_reprint_limit", sa.DECIMAL(precision=15, scale=5), nullable=True),
        )

    # Hand the type's limit back to every machine of that type. This is not
    # the arrangement that was there before the upgrade -- machines that
    # disagreed are now all on the smallest of their limits -- but it is the
    # only one the surviving data supports.
    if "free_reprint_limit" in _columns("machine_types"):
        op.execute(
            """
            UPDATE machines
            SET free_reprint_limit = machine_types.free_reprint_limit
            FROM machine_types
            WHERE machines.type_id = machine_types.id
              AND machine_types.free_reprint_limit IS NOT NULL
            """
        )
        op.drop_column("machine_types", "free_reprint_limit")
