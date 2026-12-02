"""Reconcile databases that ran the discarded reprint branch

An earlier attempt at the free reprint feature was abandoned and its branch
rewritten, but databases that had already migrated against it kept its schema.
Two things are left behind there, and neither has a migration that will ever
clean them up, because the revisions that owned them no longer exist in this
repository.

machine_types.allows_free_reprints belonged to that attempt, which gated free
reprints on a yes-or-no flag per machine type. What a type offers is now the
amount in free_reprint_limit, added in b2d5f8e1c307, so no model declares this
column and nothing reads it. It is dropped.

resources.brand and resources.color are the stranger case. Dropping them is
master's own revision 68f7daeebd7b, which such a database never ran -- but the
revision it is stamped with, 3d9a7c15b204, is re-parented onto 68f7daeebd7b
here, so alembic now counts that work as done and will never run it. The
columns would sit behind the models for good. Finishing the job here is the
only way they go.

Every step is conditional, so this is a no-op on a database that only ever
followed master: there the columns are already gone, or were never added.

The downgrade deliberately does nothing. These columns belong to revisions
that still claim them, and re-adding them here would mean two revisions
fighting over the same column on the way back down.

Revision ID: e7b36c0a4f18
Revises: a1c4e9b27d05
Create Date: 2026-12-01 00:00:00.000000

"""

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = "e7b36c0a4f18"
down_revision = "a1c4e9b27d05"
branch_labels = None
depends_on = None

# Each column the discarded branch, or a revision it stranded, left behind.
LEFTOVERS = (
    ("machine_types", "allows_free_reprints"),
    ("resources", "brand"),
    ("resources", "color"),
)


def _columns(table: str) -> set[str]:
    return {column["name"] for column in sa.inspect(op.get_bind()).get_columns(table)}


def upgrade():
    for table, column in LEFTOVERS:
        if column in _columns(table):
            op.drop_column(table, column)


def downgrade():
    # Intentionally empty. See the note above: the revisions that added these
    # columns still own them, and this one only tidies up after a history that
    # was rewritten underneath a live database.
    pass
