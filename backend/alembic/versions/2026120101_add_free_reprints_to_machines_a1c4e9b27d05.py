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

Every step checks the schema it is about to change, because this revision has
to land on two different starting points. A database that only ever followed
master has neither column. A database that ran the earlier, abandoned attempt
at this feature already has reprint_of_id, its rows, a foreign key by the same
name and uniqueness enforced by a partial unique index -- that work was
discarded in the branch, not in the database. The column means exactly what it
means here, so it is adopted along with its data rather than dropped and
recreated. Only the uniqueness is restated as a constraint, so that both
starting points end up with the schema the models declare.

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

UNIQUE_NAME = "machine_usages_reprint_of_id_key"
UI_UNIQUE_NAME = "uq_machine_usages_reprint_of_id"
# The abandoned attempt enforced the same rule with a partial unique index.
OLD_UNIQUE_INDEX = "ix_machine_usages_reprint_of_id"


def _inspector():
    return sa.inspect(op.get_bind())


def _columns(table: str) -> set[str]:
    return {column["name"] for column in _inspector().get_columns(table)}


def _indexes(table: str) -> set[str]:
    return {index["name"] for index in _inspector().get_indexes(table)}


def _unique_constraints(table: str) -> set[str]:
    return {
        constraint["name"]
        for constraint in _inspector().get_unique_constraints(table)
    }


def _foreign_keys(table: str) -> set[str]:
    return {key["name"] for key in _inspector().get_foreign_keys(table)}


def upgrade():
    if "free_reprint_limit" not in _columns("machines"):
        op.add_column(
            "machines",
            sa.Column(
                "free_reprint_limit",
                sa.DECIMAL(precision=15, scale=5),
                nullable=True,
            ),
        )

    if "reprint_of_id" not in _columns("machine_usages"):
        op.add_column(
            "machine_usages",
            sa.Column("reprint_of_id", sa.UUID(as_uuid=True), nullable=True),
        )

    if "fk_reprint_of" not in _foreign_keys("machine_usages"):
        op.create_foreign_key(
            "fk_reprint_of",
            "machine_usages",
            "machine_usages",
            ["reprint_of_id"],
            ["id"],
        )

    # Swap the abandoned attempt's partial unique index for the constraint the
    # model declares. The two enforce the same thing -- a unique constraint
    # ignores NULLs, which is all the index's WHERE clause was for -- so any
    # rows already there satisfy it and nothing is rejected on the way across.
    if OLD_UNIQUE_INDEX in _indexes("machine_usages"):
        op.drop_index(OLD_UNIQUE_INDEX, table_name="machine_usages")

    if UNIQUE_NAME not in _unique_constraints("machine_usages"):
        op.create_unique_constraint(
            UNIQUE_NAME,
            "machine_usages",
            ["reprint_of_id"],
        )


def downgrade():
    ui_revision_remains = op.get_bind().execute(sa.text("""
        SELECT EXISTS (
            SELECT 1 FROM alembic_version WHERE version_num = '9c4d1e7f2a86'
        )
    """)).scalar_one()
    if ui_revision_remains and UI_UNIQUE_NAME not in _unique_constraints("machine_usages"):
        op.create_unique_constraint(UI_UNIQUE_NAME, "machine_usages", ["reprint_of_id"])
    if UNIQUE_NAME in _unique_constraints("machine_usages"):
        op.drop_constraint(UNIQUE_NAME, "machine_usages", type_="unique")
    if not ui_revision_remains and "fk_reprint_of" in _foreign_keys("machine_usages"):
        op.drop_constraint("fk_reprint_of", "machine_usages", type_="foreignkey")
    if not ui_revision_remains and "reprint_of_id" in _columns("machine_usages"):
        op.drop_column("machine_usages", "reprint_of_id")
    if "free_reprint_limit" in _columns("machines"):
        op.drop_column("machines", "free_reprint_limit")
