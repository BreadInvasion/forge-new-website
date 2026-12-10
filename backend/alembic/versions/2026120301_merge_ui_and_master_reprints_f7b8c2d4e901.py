"""Merge the UI and master database histories.

Revision ID: f7b8c2d4e901
Revises: 9c4d1e7f2a86, b2d5f8e1c307
"""

from alembic import op
import sqlalchemy as sa


revision = "f7b8c2d4e901"
down_revision = ("9c4d1e7f2a86", "b2d5f8e1c307")
branch_labels = None
depends_on = None

UI_UNIQUE = "uq_machine_usages_reprint_of_id"
MASTER_UNIQUE = "machine_usages_reprint_of_id_key"


def upgrade():
    constraints = {
        constraint["name"]
        for constraint in sa.inspect(op.get_bind()).get_unique_constraints("machine_usages")
    }
    if UI_UNIQUE in constraints and MASTER_UNIQUE in constraints:
        op.drop_constraint(UI_UNIQUE, "machine_usages", type_="unique")


def downgrade():
    # The master constraint continues to enforce the same rule on both heads.
    pass
