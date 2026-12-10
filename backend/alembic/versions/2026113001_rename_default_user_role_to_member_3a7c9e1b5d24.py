"""Rename the Default User role to Member

Revision ID: 3a7c9e1b5d24
Revises: 68f7daeebd7b
Create Date: 2026-11-30 10:14:52.301887

"""

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = "3a7c9e1b5d24"
down_revision = "68f7daeebd7b"
branch_labels = None
depends_on = None


# The role every account picks up on email verification is looked up by its
# permission set, not by its name (see verifications.py), and nothing else in
# the codebase matches on the name, so this only changes the label. The label
# is user-facing though: it is sent as `display_role` and shown as the user's
# role in the frontend.
#
# Without this the seed in initial_data.py, which creates the role only when no
# role of that name exists, would add a SECOND role with the same permissions
# to every database that already has the old one, instead of renaming it.


def upgrade():
    # The guard keeps this a no-op rather than a unique-constraint failure on a
    # database where a "Member" role has already been made by hand.
    op.execute(
        """
        UPDATE roles
        SET name = 'Member'
        WHERE name = 'Default User'
          AND NOT EXISTS (SELECT 1 FROM roles WHERE name = 'Member')
        """
    )


def downgrade():
    op.execute(
        """
        UPDATE roles
        SET name = 'Default User'
        WHERE name = 'Member'
          AND NOT EXISTS (SELECT 1 FROM roles WHERE name = 'Default User')
        """
    )
