"""llm_budget_alert (COST-02): one row per month and threshold once its alert was sent

Expand only: one new table. Renumber when stacked after the approvals branch (it also uses 0009).

Revision ID: 0009
Revises: 0008
"""

import sqlalchemy as sa
from alembic import op

revision = "0009"
down_revision = "0008"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "llm_budget_alert",
        sa.Column("month", sa.Date(), nullable=False),
        sa.Column("threshold", sa.SmallInteger(), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.PrimaryKeyConstraint("month", "threshold"),
    )


def downgrade() -> None:
    op.drop_table("llm_budget_alert")
