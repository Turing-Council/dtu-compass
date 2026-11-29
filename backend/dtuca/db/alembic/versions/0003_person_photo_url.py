"""person.photo_url: the portrait URL a source published (the cached copy is ``photo_key``, PIPE-10)

Revision ID: 0003
Revises: 0002
"""

import sqlalchemy as sa
from alembic import op

revision = "0003"
down_revision = "0002"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Expand only (nullable, no backfill needed): old code ignores the column.
    op.add_column("person", sa.Column("photo_url", sa.Text(), nullable=True))


def downgrade() -> None:
    op.drop_column("person", "photo_url")
