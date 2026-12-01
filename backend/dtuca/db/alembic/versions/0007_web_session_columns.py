"""web_session: what web sign-in needs (#87, SEC-05, SEC-07)

Expand only. Nothing has written ``web_session`` before this revision (it was a stub), so the new
NOT NULL ``token_hash`` cannot meet an existing row.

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
    op.add_column("web_session", sa.Column("token_hash", sa.Text(), nullable=False))
    op.add_column("web_session", sa.Column("id_token_enc", sa.LargeBinary(), nullable=True))
    for name in ("created_at", "last_seen_at"):
        op.add_column(
            "web_session",
            sa.Column(
                name, sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
            ),
        )
    op.create_unique_constraint("uq_web_session_token_hash", "web_session", ["token_hash"])


def downgrade() -> None:
    op.drop_constraint("uq_web_session_token_hash", "web_session", type_="unique")
    for name in ("last_seen_at", "created_at", "id_token_enc", "token_hash"):
        op.drop_column("web_session", name)
