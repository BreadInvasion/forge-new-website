"""Support open sessions billed by material and multiple resources per use."""

import sqlalchemy as sa
from alembic import op

revision = "58cc2d19e406"
down_revision = "8290f6b71d4e"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("machine_types", sa.Column("manual_materials", sa.Boolean(), server_default=sa.false(), nullable=False))
    op.create_check_constraint("check_manual_billing_mode", "machine_types", "NOT (manual_hourly AND manual_materials)")
    op.add_column("machine_hourly_sessions", sa.Column("material_billing", sa.Boolean(), server_default=sa.false(), nullable=False))
    op.add_column(
        "resource_usage_quantities",
        sa.Column("line_id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
    )
    # The original primary key included resource_slot_id. PostgreSQL dropped
    # that constraint when an earlier migration removed the column.
    primary_key = sa.inspect(op.get_bind()).get_pk_constraint("resource_usage_quantities")["name"]
    if primary_key:
        op.drop_constraint(primary_key, "resource_usage_quantities", type_="primary")
    op.create_primary_key("resource_usage_quantities_pkey", "resource_usage_quantities", ["machine_usage_id", "line_id"])


def downgrade() -> None:
    conn = op.get_bind()
    if conn.execute(sa.text(
        "SELECT 1 FROM resource_usage_quantities GROUP BY machine_usage_id HAVING count(*) > 1 LIMIT 1"
    )).scalar() is not None:
        raise RuntimeError("Cannot downgrade while usage records contain multiple material lines.")
    if conn.execute(sa.text("SELECT 1 FROM machine_hourly_sessions WHERE material_billing LIMIT 1")).scalar() is not None:
        raise RuntimeError("Finish or clear active material sessions before downgrading.")

    op.drop_constraint("resource_usage_quantities_pkey", "resource_usage_quantities", type_="primary")
    op.drop_column("resource_usage_quantities", "line_id")
    op.drop_column("machine_hourly_sessions", "material_billing")
    op.drop_constraint("check_manual_billing_mode", "machine_types", type_="check")
    op.drop_column("machine_types", "manual_materials")
