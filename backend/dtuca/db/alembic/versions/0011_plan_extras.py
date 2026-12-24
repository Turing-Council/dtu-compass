"""plan.extras_json (PLAN-13): what a plan holds besides courses, today the master's thesis

Expand only: one new nullable column. Older code ignores it. ``if_not_exists``: a rollback sets
``alembic_version`` back and keeps the column (docs/runbook.md), so this may run on it again.

Revision ID: 0011
Revises: 0010
"""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0011"
down_revision = "0010"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "plan", sa.Column("extras_json", postgresql.JSONB(), nullable=True), if_not_exists=True
    )


def downgrade() -> None:
    op.drop_column("plan", "extras_json")
