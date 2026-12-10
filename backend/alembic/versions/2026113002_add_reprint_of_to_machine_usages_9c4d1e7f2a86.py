"""add reprint_of to machine_usages

Revision ID: 9c4d1e7f2a86
Revises: 3a7c9e1b5d24
Create Date: 2026-11-30 13:41:08.447213

"""

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = "9c4d1e7f2a86"
down_revision = "3a7c9e1b5d24"
branch_labels = None
depends_on = None


# machine_usages.is_reprint was set straight from the request body, and the
# route zeroed the whole cost whenever it was true, so any member could tick
# "Is this a reprint?" on every print and never be billed for machine time or
# shop material. The usage then contributed nothing to the charge sheet, which
# sums machine_usages.cost, while its resource_usage_quantities rows still
# recorded the real consumption.
#
# reprint_of_id points a reprint at the failed usage it is claiming. The route
# only sets it after checking the caller owns that failure, so the column is
# the server's record of an entitlement rather than a client assertion. The
# unique constraint is the part that enforces "one free reprint per failure":
# without it, two concurrent requests could both pass the application-level
# check and claim the same failed usage.
#
# Rows that predate this are left alone. Their is_reprint flags were only ever
# client claims and cannot be reconstructed now, so they keep whatever they
# have; nothing in the code reads is_reprint without reprint_of_id after this.


UI_UNIQUE = "uq_machine_usages_reprint_of_id"
MASTER_UNIQUE = "machine_usages_reprint_of_id_key"


def upgrade():
    # The master lineage already creates this field with equivalent constraints.
    columns = sa.inspect(op.get_bind()).get_columns("machine_usages")
    if any(column["name"] == "reprint_of_id" for column in columns):
        return

    op.add_column(
        "machine_usages",
        sa.Column("reprint_of_id", sa.UUID(as_uuid=True), nullable=True),
    )
    op.create_unique_constraint(
        UI_UNIQUE, "machine_usages", ["reprint_of_id"]
    )
    op.create_foreign_key(
        "fk_reprint_of",
        "machine_usages",
        "machine_usages",
        ["reprint_of_id"],
        ["id"],
    )


def downgrade():
    constraints = {
        constraint["name"]
        for constraint in sa.inspect(op.get_bind()).get_unique_constraints("machine_usages")
    }
    if UI_UNIQUE not in constraints:
        return
    op.drop_constraint(UI_UNIQUE, "machine_usages", type_="unique")
    if MASTER_UNIQUE in constraints:
        return
    op.drop_constraint("fk_reprint_of", "machine_usages", type_="foreignkey")
    op.drop_column("machine_usages", "reprint_of_id")
