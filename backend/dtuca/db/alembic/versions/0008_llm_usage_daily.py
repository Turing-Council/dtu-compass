"""llm_usage_daily (COST-02) and the ``edit`` approval action (AGT-08), for the assistant (#80)

Expand only: one new table, and ``pending_approval.action`` also allows ``edit`` (an assistant's
change to the text of a shared plan, which the owner approves). The CHECK is recreated with the
longer list; every existing row still satisfies it.

Revision ID: 0008
Revises: 0006 (0007 once stacked on the web sign-in branch)
"""

import sqlalchemy as sa
from alembic import op

revision = "0008"
down_revision = "0006"  # becomes "0007" (web_session columns) when stacked on web sign-in
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "llm_usage_daily",
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=True),
        sa.Column("day", sa.Date(), nullable=False),
        sa.Column("tokens_in", sa.BigInteger(), server_default="0", nullable=False),
        sa.Column("tokens_out", sa.BigInteger(), server_default="0", nullable=False),
        sa.Column("cost_eur", sa.Numeric(12, 6), server_default="0", nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["app_user.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("user_id", "day", name="uq_llm_usage_daily_user_day"),
    )
    op.create_index("ix_llm_usage_daily_day", "llm_usage_daily", ["day"], unique=False)
    _actions("'publish', 'unlist', 'share_grades', 'delete', 'edit'")


def downgrade() -> None:
    op.execute("DELETE FROM pending_approval WHERE action = 'edit'")
    _actions("'publish', 'unlist', 'share_grades', 'delete'")
    op.drop_index("ix_llm_usage_daily_day", table_name="llm_usage_daily")
    op.drop_table("llm_usage_daily")


def _actions(listed: str) -> None:
    op.drop_constraint("ck_action", "pending_approval", type_="check")
    op.create_check_constraint("ck_action", "pending_approval", f"action IN ({listed})")
