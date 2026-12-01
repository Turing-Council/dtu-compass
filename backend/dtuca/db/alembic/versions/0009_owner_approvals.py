"""Owner approvals (AGT-08) and recent sign-in for approving (#87, SEC-07)

Expand only: ``web_session.auth_time`` (when the council last authenticated the user, from the ID
token; NULL for sessions made before this revision, which therefore count as not recent), and
``pending_approval.decision`` also allows ``stale`` (an approved ``edit`` that no longer applies,
so nothing was changed). The CHECK is recreated with the longer list; every existing row still
satisfies it.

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
    op.add_column("web_session", sa.Column("auth_time", sa.DateTime(timezone=True), nullable=True))
    _decisions("'approved', 'rejected', 'stale'")


def downgrade() -> None:
    op.execute("UPDATE pending_approval SET decision = 'rejected' WHERE decision = 'stale'")
    _decisions("'approved', 'rejected'")
    op.drop_column("web_session", "auth_time")


def _decisions(listed: str) -> None:
    op.drop_constraint("ck_decision", "pending_approval", type_="check")
    op.create_check_constraint("ck_decision", "pending_approval", f"decision IN ({listed})")
