"""accounts, personal tokens, plan versions, pending approvals, write-rate counters

Expand only: new tables, and one foreign key on the existing ``plan.owner_id`` added ``NOT VALID``
(no table scan) and then validated in an ``autocommit_block``, i.e. after the migration's own
transaction has committed, so the validation scan does not run under the lock ``ADD CONSTRAINT``
took (ADR-005). Templates have ``owner_id`` NULL, which a foreign key allows, so validation cannot
fail on existing rows; were it ever to, the tables above would already exist and the fix is to
repair the rows and re-run ``VALIDATE CONSTRAINT`` by hand. ``plan.owner_id`` also gets an index.

Revision ID: 0005
Revises: 0004
"""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0005"
down_revision = "0004"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "app_user",
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("idp_subject", sa.Text(), nullable=True),
        sa.Column("display_name", sa.Text(), nullable=False),
        sa.Column("programme_code", sa.Text(), nullable=True),
        sa.Column("start_term", sa.Text(), nullable=True),
        sa.Column("locale", sa.Text(), server_default="en", nullable=False),
        sa.Column("aggregate_opt_in", sa.Boolean(), server_default="false", nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint("locale IN ('en', 'da')", name="ck_locale"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("idp_subject", name="uq_app_user_idp_subject"),
    )
    op.create_table(
        "personal_token",
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("name", sa.Text(), nullable=False),
        sa.Column("hash", sa.Text(), nullable=False),
        sa.Column("scopes", sa.ARRAY(sa.Text()), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("last_used_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint(
            "scopes <@ ARRAY['plans:read', 'plans:write']::text[]", name="ck_token_scopes"
        ),
        sa.ForeignKeyConstraint(["user_id"], ["app_user.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("hash", name="uq_personal_token_hash"),
    )
    op.create_table(
        "web_session",
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("refresh_token_enc", sa.LargeBinary(), nullable=True),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["app_user.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_table(
        "write_rate",
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("bucket", sa.BigInteger(), nullable=False),
        sa.Column("n", sa.Integer(), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["app_user.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("user_id", "bucket"),
    )
    op.create_index("ix_write_rate_bucket", "write_rate", ["bucket"], unique=False)
    op.create_table(
        "pending_approval",
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("plan_id", sa.Uuid(), nullable=False),
        sa.Column("action", sa.Text(), nullable=False),
        sa.Column(
            "change_json",
            postgresql.JSONB(astext_type=sa.Text()),
            server_default="{}",
            nullable=False,
        ),
        sa.Column("requested_by_kind", sa.Text(), nullable=False),
        sa.Column("client_id", sa.Text(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("decided_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("decision", sa.Text(), nullable=True),
        sa.CheckConstraint(
            "action IN ('publish', 'unlist', 'share_grades', 'delete')", name="ck_action"
        ),
        sa.CheckConstraint("decision IN ('approved', 'rejected')", name="ck_decision"),
        sa.CheckConstraint(
            "requested_by_kind IN ('assistant', 'mcp')", name="ck_requested_by_kind"
        ),
        sa.ForeignKeyConstraint(["plan_id"], ["plan.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_pending_approval_plan", "pending_approval", ["plan_id"], unique=False)
    op.create_table(
        "plan_report",
        sa.Column("plan_id", sa.Uuid(), nullable=False),
        sa.Column("reporter_id", sa.Uuid(), nullable=False),
        sa.Column("reason", sa.Text(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("resolved_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(["plan_id"], ["plan.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["reporter_id"], ["app_user.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("plan_id", "reporter_id"),
    )
    op.create_table(
        "plan_star",
        sa.Column("plan_id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.ForeignKeyConstraint(["plan_id"], ["plan.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], ["app_user.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("plan_id", "user_id"),
    )
    op.create_table(
        "plan_version",
        sa.Column("plan_id", sa.Uuid(), nullable=False),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.Column("items_json", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("meta_json", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("actor_user_id", sa.Uuid(), nullable=True),
        sa.Column("actor_kind", sa.Text(), nullable=False),
        sa.Column("client_id", sa.Text(), nullable=True),
        sa.Column("message", sa.Text(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint("actor_kind IN ('web', 'assistant', 'mcp')", name="ck_actor_kind"),
        sa.ForeignKeyConstraint(["actor_user_id"], ["app_user.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["plan_id"], ["plan.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("plan_id", "version"),
    )
    op.execute(
        "ALTER TABLE plan ADD CONSTRAINT plan_owner_id_fkey FOREIGN KEY (owner_id) "
        "REFERENCES app_user (id) ON DELETE CASCADE NOT VALID"
    )
    op.create_index("ix_plan_owner", "plan", ["owner_id"], unique=False)
    with op.get_context().autocommit_block():
        op.execute("ALTER TABLE plan VALIDATE CONSTRAINT plan_owner_id_fkey")


def downgrade() -> None:
    op.drop_index("ix_plan_owner", table_name="plan")
    op.drop_constraint("plan_owner_id_fkey", "plan", type_="foreignkey")
    op.drop_table("plan_version")
    op.drop_table("plan_star")
    op.drop_table("plan_report")
    op.drop_index("ix_pending_approval_plan", table_name="pending_approval")
    op.drop_table("pending_approval")
    op.drop_index("ix_write_rate_bucket", table_name="write_rate")
    op.drop_table("write_rate")
    op.drop_table("web_session")
    op.drop_table("personal_token")
    op.drop_table("app_user")
