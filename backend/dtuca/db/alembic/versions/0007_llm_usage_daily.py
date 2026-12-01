"""llm_usage_daily: assistant token and EUR usage per user per day (COST-02, #80)

Expand only: one new table, nothing existing changes.

Revision ID: 0007
Revises: 0006
"""

import sqlalchemy as sa
from alembic import op

revision = "0007"
down_revision = "0006"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "llm_usage_daily",
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("day", sa.Date(), nullable=False),
        sa.Column("tokens_in", sa.BigInteger(), server_default="0", nullable=False),
        sa.Column("tokens_out", sa.BigInteger(), server_default="0", nullable=False),
        sa.Column("cost_eur", sa.Numeric(12, 6), server_default="0", nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["app_user.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("user_id", "day"),
    )
    op.create_index("ix_llm_usage_daily_day", "llm_usage_daily", ["day"], unique=False)


def downgrade() -> None:
    op.drop_index("ix_llm_usage_daily_day", table_name="llm_usage_daily")
    op.drop_table("llm_usage_daily")
