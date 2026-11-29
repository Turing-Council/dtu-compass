"""dataset_release.replaced_release_id: the release that was live before this one (rollback target)

Revision ID: 0002
Revises: 0001
"""

import sqlalchemy as sa
from alembic import op

revision = "0002"
down_revision = "0001"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Expand only (nullable, no backfill needed): old code ignores the column.
    op.add_column(
        "dataset_release",
        sa.Column(
            "replaced_release_id",
            sa.BigInteger(),
            sa.ForeignKey("dataset_release.id", ondelete="SET NULL"),
            nullable=True,
        ),
    )


def downgrade() -> None:
    op.drop_column("dataset_release", "replaced_release_id")
