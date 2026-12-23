"""Catalogue tables (docs/rebuild/02-architecture.md §3.1). Written only by the pipeline.

Current-release switch (PIPE-07): a single-row pointer table, ``current_release``
(``id`` is pinned to 1 by a CHECK, ``release_id`` is a FK to ``dataset_release``).
Publish and rollback are the same statement, ``UPDATE current_release SET release_id = :id``,
run in one transaction together with the ``dataset_release.status`` bookkeeping. Readers poll
``SELECT release_id FROM current_release`` (§4.2). Chosen over a partial unique index on
``status = 'published'`` because that needs two UPDATEs (demote old, promote new) ordered
correctly to avoid a transient unique violation, and a rollback has to re-promote an older row;
the pointer is one row write and ``status`` stays a label.

Publish protocol: publish and rollback start with ``SELECT release_id FROM current_release FOR
UPDATE`` (or an advisory lock) so two racing calls serialise, then ``INSERT INTO current_release
(id, release_id) VALUES (1, :id) ON CONFLICT (id) DO UPDATE SET release_id = EXCLUDED.release_id,
switched_at = now()`` (the table starts empty, so the first publish inserts), and fix up
``status`` in the same transaction. The loader trusts only ``current_release`` (and treats "no row"
as "nothing published"); ``status`` is display-only and not constrained to match the pointer.

Missing values are NULL, never sentinel strings (CAT-11). The user-data tables at the end (``plan``,
``plan_item``, ``feedback``; §3.2) are written by the tools, not the pipeline, and are never
versioned by release.
"""

from datetime import date, datetime
from decimal import Decimal
from typing import Any
from uuid import UUID, uuid4

from sqlalchemy import (
    ARRAY,
    BigInteger,
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    ForeignKeyConstraint,
    Index,
    Integer,
    LargeBinary,
    Numeric,
    SmallInteger,
    Text,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column

TextArray = ARRAY(Text)


class Base(DeclarativeBase):
    pass


def _check_in(col: str, values: tuple[str, ...]) -> CheckConstraint:
    listed = ", ".join(f"'{v}'" for v in values)
    return CheckConstraint(f"{col} IN ({listed})", name=f"ck_{col}")


def _release_fk() -> Mapped[int]:
    return mapped_column(ForeignKey("dataset_release.id", ondelete="CASCADE"), primary_key=True)


def _course_fk() -> ForeignKeyConstraint:
    return ForeignKeyConstraint(
        ["release_id", "academic_year", "code"],
        ["course.release_id", "course.academic_year", "course.code"],
        ondelete="CASCADE",
    )


class DatasetRelease(Base):
    __tablename__ = "dataset_release"
    __table_args__ = (_check_in("status", ("candidate", "published", "rolled_back")),)

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    status: Mapped[str] = mapped_column(Text, server_default="candidate")
    sources_json: Mapped[dict[str, Any]] = mapped_column(JSONB, server_default="{}")
    info_as_of: Mapped[date | None] = mapped_column(Date)
    grades_as_of: Mapped[date | None] = mapped_column(Date)
    evals_as_of: Mapped[date | None] = mapped_column(Date)
    validation_report_json: Mapped[dict[str, Any] | None] = mapped_column(JSONB)
    embedding_model: Mapped[str | None] = mapped_column(Text)
    # Set when this release goes live: the release it replaced. Rollback returns to it.
    replaced_release_id: Mapped[int | None] = mapped_column(
        ForeignKey("dataset_release.id", ondelete="SET NULL")
    )


class CurrentRelease(Base):
    """Single-row pointer to the published release; see the module docstring."""

    __tablename__ = "current_release"
    __table_args__ = (CheckConstraint("id = 1", name="ck_current_release_single_row"),)

    id: Mapped[int] = mapped_column(SmallInteger, primary_key=True, autoincrement=False)
    release_id: Mapped[int] = mapped_column(ForeignKey("dataset_release.id"))
    switched_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class Course(Base):
    __tablename__ = "course"

    release_id: Mapped[int] = _release_fk()
    academic_year: Mapped[str] = mapped_column(Text, primary_key=True)
    code: Mapped[str] = mapped_column(Text, primary_key=True)
    title_en: Mapped[str | None] = mapped_column(Text)
    title_da: Mapped[str | None] = mapped_column(Text)
    level: Mapped[list[str]] = mapped_column(TextArray, server_default="{}")
    ects: Mapped[Decimal | None] = mapped_column(Numeric(4, 1))
    language: Mapped[list[str]] = mapped_column(TextArray, server_default="{}")
    campus: Mapped[str | None] = mapped_column(Text)
    department_code: Mapped[str | None] = mapped_column(Text)
    department_name: Mapped[str | None] = mapped_column(Text)
    offered_periods: Mapped[list[str]] = mapped_column(TextArray, server_default="{}")
    span_periods: Mapped[int | None] = mapped_column(SmallInteger)
    duration_weeks: Mapped[int | None] = mapped_column(SmallInteger)
    slots: Mapped[list[str]] = mapped_column(TextArray, server_default="{}")
    # Alternative schedules as [[code, ...], ...]: attend one group, all of its slots; `[]` =
    # `slots` is the one group (rows from before the column). See dtuca.domain.slots.
    schedule_groups: Mapped[list[list[str]]] = mapped_column(JSONB, server_default="[]")
    exam_form: Mapped[list[str]] = mapped_column(TextArray, server_default="{}")
    aids: Mapped[str | None] = mapped_column(Text)
    examiner: Mapped[str | None] = mapped_column(Text)
    grading_scale: Mapped[str | None] = mapped_column(Text)
    exam_slot: Mapped[str | None] = mapped_column(Text)
    exam_date_text: Mapped[str | None] = mapped_column(Text)
    point_lock_codes: Mapped[list[str]] = mapped_column(TextArray, server_default="{}")
    previous_codes: Mapped[list[str]] = mapped_column(TextArray, server_default="{}")
    discontinued: Mapped[bool] = mapped_column(Boolean, server_default="false")
    # Sanitised HTML per section; shape and versioning: dtuca.catalogue.payloads.CourseText
    text_json: Mapped[dict[str, Any]] = mapped_column(JSONB, server_default="{}")
    # Derived per-course stats; shape and versioning: dtuca.catalogue.payloads.CourseStats
    stats_json: Mapped[dict[str, Any]] = mapped_column(JSONB, server_default="{}")


class CourseTermStats(Base):
    __tablename__ = "course_term_stats"
    __table_args__ = (
        CheckConstraint(
            "grade_counts IS NULL OR cardinality(grade_counts) = 10", name="ck_grade_counts_len"
        ),
    )

    release_id: Mapped[int] = _release_fk()
    code: Mapped[str] = mapped_column(Text, primary_key=True)
    term: Mapped[str] = mapped_column(Text, primary_key=True)
    grade_counts: Mapped[list[int] | None] = mapped_column(
        ARRAY(Integer)
    )  # int[10]; NULL = no data
    grades_hidden: Mapped[bool] = mapped_column(Boolean, server_default="false")  # <= 3 students
    # Raw 1..5 answer counts per question; shape: dtuca.catalogue.payloads.TermEvalCounts
    eval_counts: Mapped[dict[str, Any] | None] = mapped_column(JSONB)
    inherited_from_code: Mapped[str | None] = mapped_column(Text)


class PrereqEdge(Base):
    __tablename__ = "prereq_edge"
    __table_args__ = (_check_in("kind", ("mandatory", "recommended", "legacy")),)

    release_id: Mapped[int] = _release_fk()
    academic_year: Mapped[str] = mapped_column(Text, primary_key=True)
    # Direction (see dtuca.catalogue.payloads): to_code is the course that requires from_code.
    from_code: Mapped[str] = mapped_column(Text, primary_key=True)  # the required course
    to_code: Mapped[str] = mapped_column(Text, primary_key=True)  # the course with the requirement
    kind: Mapped[str] = mapped_column(Text, primary_key=True)
    group_id: Mapped[int] = mapped_column(SmallInteger, primary_key=True)  # same group = OR


class PrereqHint(Base):
    __tablename__ = "prereq_hint"
    __table_args__ = (_course_fk(),)

    release_id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    academic_year: Mapped[str] = mapped_column(Text, primary_key=True)
    code: Mapped[str] = mapped_column(Text, primary_key=True)
    kind: Mapped[str] = mapped_column(Text, primary_key=True)
    text: Mapped[str] = mapped_column(Text, primary_key=True)


class Person(Base):
    __tablename__ = "person"

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    name: Mapped[str] = mapped_column(Text)
    profile_url: Mapped[str | None] = mapped_column(Text)
    photo_url: Mapped[str | None] = mapped_column(Text)  # as a source published it; not served
    photo_key: Mapped[str | None] = mapped_column(Text)  # our cached copy (PIPE-10)


class CoursePerson(Base):
    __tablename__ = "course_person"
    __table_args__ = (_check_in("role", ("main", "co")), _course_fk())

    release_id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    academic_year: Mapped[str] = mapped_column(Text, primary_key=True)
    code: Mapped[str] = mapped_column(Text, primary_key=True)
    person_id: Mapped[str] = mapped_column(ForeignKey("person.id"), primary_key=True)
    role: Mapped[str] = mapped_column(Text, primary_key=True)
    position: Mapped[int] = mapped_column(SmallInteger, server_default="0")


class StudyLine(Base):
    __tablename__ = "study_line"

    release_id: Mapped[int] = _release_fk()
    code: Mapped[str] = mapped_column(Text, primary_key=True)
    name: Mapped[str] = mapped_column(Text)
    level: Mapped[str | None] = mapped_column(Text)


class CourseStudyLine(Base):
    __tablename__ = "course_study_line"
    __table_args__ = (
        _check_in("category", ("foundation", "programme")),
        _course_fk(),
        ForeignKeyConstraint(
            ["release_id", "study_line_code"],
            ["study_line.release_id", "study_line.code"],
            ondelete="CASCADE",
        ),
        Index("ix_course_study_line_line", "release_id", "study_line_code"),
    )

    release_id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    academic_year: Mapped[str] = mapped_column(Text, primary_key=True)
    code: Mapped[str] = mapped_column(Text, primary_key=True)
    study_line_code: Mapped[str] = mapped_column(Text, primary_key=True)
    # How the course page files the course under the line: "Polytechnical foundation (BSc), X" is
    # foundation, "Programme specific course (BSc), X" is programme; NULL for any other heading
    # (and for releases imported from before the column existed). Feeds the starter templates.
    category: Mapped[str | None] = mapped_column(Text)


class CourseEmbedding(Base):
    __tablename__ = "course_embedding"

    release_id: Mapped[int] = _release_fk()
    code: Mapped[str] = mapped_column(Text, primary_key=True)
    model: Mapped[str] = mapped_column(Text)
    vector: Mapped[bytes] = mapped_column(LargeBinary)  # 384 x float32 (latest offering's text)


class VocabularyMap(Base):
    """Data, not code (CAT-08): kind is study_line, person_slug, ..."""

    __tablename__ = "vocabulary_map"

    kind: Mapped[str] = mapped_column(Text, primary_key=True)
    raw_value: Mapped[str] = mapped_column(Text, primary_key=True)
    canonical_value: Mapped[str] = mapped_column(Text)


# --- user data (02-architecture §3.2) ----------------------------------------------------------
# ``plan.owner_id`` references ``app_user`` (migration 0005 added the FK ``NOT VALID``, then
# validated it: ADR-005). Starter templates (SHR-05a) are ``plan`` rows with
# ``template_kind = 'starter'`` and no owner (ADR-005), so curated and community plans later need
# no second table.


class Plan(Base):
    __tablename__ = "plan"
    __table_args__ = (
        _check_in("visibility", ("private", "unlisted", "public")),
        _check_in("template_kind", ("starter", "curated")),
        Index(
            "ix_plan_template",
            "template_kind",
            "programme_code",
            "start_term",
            postgresql_where=text("template_kind IS NOT NULL"),
        ),
        # One starter template (draft or reviewed) per programme and start term.
        Index(
            "uq_plan_starter",
            "programme_code",
            "start_term",
            unique=True,
            postgresql_where=text("template_kind = 'starter'"),
        ),
        UniqueConstraint("slug", name="uq_plan_slug"),
        Index("ix_plan_owner", "owner_id"),  # get_me, the 20-plan cap, cascade from app_user
    )

    id: Mapped[UUID] = mapped_column(
        primary_key=True, default=uuid4, server_default=func.gen_random_uuid()
    )
    # ACC-04: the FK cascades, so account deletion (``dtuca.api.account``) sets ``owner_id`` NULL
    # on the plans it anonymises *before* deleting the ``app_user`` row. Templates have no owner
    # either; ``template_kind`` tells them apart.
    owner_id: Mapped[UUID | None] = mapped_column(ForeignKey("app_user.id", ondelete="CASCADE"))
    title: Mapped[str] = mapped_column(Text)
    description: Mapped[str | None] = mapped_column(Text)
    programme_code: Mapped[str | None] = mapped_column(Text)  # study_line code
    start_term: Mapped[str | None] = mapped_column(Text)
    visibility: Mapped[str] = mapped_column(Text, server_default="private")
    slug: Mapped[str | None] = mapped_column(Text)
    share_grades: Mapped[bool] = mapped_column(Boolean, server_default="false")
    forked_from_id: Mapped[UUID | None] = mapped_column(ForeignKey("plan.id", ondelete="SET NULL"))
    template_kind: Mapped[str | None] = mapped_column(Text)
    tags: Mapped[list[str]] = mapped_column(TextArray, server_default="{}")
    ects_target: Mapped[int] = mapped_column(SmallInteger, server_default="30")
    # What the plan holds besides courses (``domain.plan.Extras``, today the thesis); NULL: nothing.
    extras_json: Mapped[dict[str, Any] | None] = mapped_column(JSONB(none_as_null=True))
    star_count: Mapped[int] = mapped_column(Integer, server_default="0")
    fork_count: Mapped[int] = mapped_column(Integer, server_default="0")
    hidden_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    version: Mapped[int] = mapped_column(Integer, server_default="1")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    # Templates only: nothing unreviewed is ever listed or served; the release it was drafted from.
    reviewed: Mapped[bool] = mapped_column(Boolean, server_default="false")
    source_release_id: Mapped[int | None] = mapped_column(
        ForeignKey("dataset_release.id", ondelete="SET NULL")
    )


class PlanItem(Base):
    __tablename__ = "plan_item"
    __table_args__ = (_check_in("status", ("planned", "enrolled", "passed", "failed")),)

    plan_id: Mapped[UUID] = mapped_column(
        ForeignKey("plan.id", ondelete="CASCADE"), primary_key=True
    )
    item_id: Mapped[str] = mapped_column(Text, primary_key=True)
    course_code: Mapped[str] = mapped_column(Text)
    start_term: Mapped[str] = mapped_column(Text)
    span_periods: Mapped[int] = mapped_column(SmallInteger, server_default="1")
    status: Mapped[str] = mapped_column(Text, server_default="planned")
    grade: Mapped[int | None] = mapped_column(SmallInteger)
    suggested: Mapped[bool] = mapped_column(Boolean, server_default="false")
    position: Mapped[int] = mapped_column(Integer, server_default="0")


class Feedback(Base):
    """FDB-01..04. ``context`` holds scrubbed extras; a data issue keeps its ``kind`` there."""

    __tablename__ = "feedback"
    __table_args__ = (
        _check_in("source", ("web", "mcp")),
        _check_in("category", ("data_issue", "bug", "idea", "assistant_vote", "survey")),
        _check_in("status", ("new", "triaged", "resolved", "wontfix")),
        Index("ix_feedback_created_at", "created_at"),
        Index("ix_feedback_course", "course_code", "dataset_release_id"),
        Index("ix_feedback_source", "source"),
        Index("ix_feedback_sentry_event_id", "sentry_event_id"),
    )

    id: Mapped[UUID] = mapped_column(
        primary_key=True, default=uuid4, server_default=func.gen_random_uuid()
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    source: Mapped[str] = mapped_column(Text)
    category: Mapped[str] = mapped_column(Text)
    course_code: Mapped[str | None] = mapped_column(Text)
    dataset_release_id: Mapped[int | None] = mapped_column(
        ForeignKey("dataset_release.id", ondelete="SET NULL")
    )
    sentry_event_id: Mapped[str | None] = mapped_column(Text)
    rating: Mapped[int | None] = mapped_column(SmallInteger)
    message: Mapped[str | None] = mapped_column(Text)
    contact: Mapped[str | None] = mapped_column(Text)
    context: Mapped[dict[str, Any]] = mapped_column(JSONB, server_default="{}")
    status: Mapped[str] = mapped_column(Text, server_default="new")


class AppUser(Base):
    """A signed-in student. ``idp_subject`` stays NULL until web sign-in exists (users made by the
    admin CLI). No student number, no email (PRIV-02)."""

    __tablename__ = "app_user"
    __table_args__ = (
        _check_in("locale", ("en", "da")),
        UniqueConstraint("idp_subject", name="uq_app_user_idp_subject"),
    )

    id: Mapped[UUID] = mapped_column(
        primary_key=True, default=uuid4, server_default=func.gen_random_uuid()
    )
    idp_subject: Mapped[str | None] = mapped_column(Text)
    display_name: Mapped[str] = mapped_column(Text)
    programme_code: Mapped[str | None] = mapped_column(Text)
    start_term: Mapped[str | None] = mapped_column(Text)
    locale: Mapped[str] = mapped_column(Text, server_default="en")
    aggregate_opt_in: Mapped[bool] = mapped_column(Boolean, server_default="false")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    # Unused: account deletion removes the row (ACC-04, ADR-010 amendment). Kept until a contract
    # migration, because an api replica still running the old code reads it during a deploy.
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class WebSession(Base):
    """A web sign-in (§7, ``dtuca.api.web_auth``). The cookie holds a random id; only its SHA-256
    is stored. The council refresh token (for sign-out) is Fernet-encrypted. ``expires_at`` is
    the absolute end; ``last_seen_at`` drives the idle timeout."""

    __tablename__ = "web_session"
    __table_args__ = (UniqueConstraint("token_hash", name="uq_web_session_token_hash"),)

    id: Mapped[UUID] = mapped_column(
        primary_key=True, default=uuid4, server_default=func.gen_random_uuid()
    )
    user_id: Mapped[UUID] = mapped_column(ForeignKey("app_user.id", ondelete="CASCADE"))
    refresh_token_enc: Mapped[bytes | None] = mapped_column(LargeBinary)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    token_hash: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    last_seen_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    # When the council last authenticated the user (ID token ``auth_time``): approving needs a
    # recent one (AGT-08). NULL: unknown, never recent.
    auth_time: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class PersonalToken(Base):
    """AGT-07 / SEC-05: only the SHA-256 of ``dtuca_pat_<random>`` is stored (``dtuca.auth``)."""

    __tablename__ = "personal_token"
    __table_args__ = (
        UniqueConstraint("hash", name="uq_personal_token_hash"),
        CheckConstraint(
            "scopes <@ ARRAY['plans:read', 'plans:write']::text[]", name="ck_token_scopes"
        ),
    )

    id: Mapped[UUID] = mapped_column(
        primary_key=True, default=uuid4, server_default=func.gen_random_uuid()
    )
    user_id: Mapped[UUID] = mapped_column(ForeignKey("app_user.id", ondelete="CASCADE"))
    name: Mapped[str] = mapped_column(Text)
    hash: Mapped[str] = mapped_column(Text)
    scopes: Mapped[list[str]] = mapped_column(TextArray)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    last_used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class PlanVersion(Base):
    """A full snapshot of a plan after every write: undo (PLAN-10), diff (AGT-08) and the audit
    trail (SEC-05). ``items_json`` carries grades (the owner's private data); visibility and
    ``share_grades`` are not versioned. **Never serve this table on a shared view** (shared plans,
    templates, the gallery): history and grades belong to the owner's own tools only."""

    __tablename__ = "plan_version"
    __table_args__ = (_check_in("actor_kind", ("web", "assistant", "mcp")),)

    plan_id: Mapped[UUID] = mapped_column(
        ForeignKey("plan.id", ondelete="CASCADE"), primary_key=True
    )
    version: Mapped[int] = mapped_column(Integer, primary_key=True)
    items_json: Mapped[list[dict[str, Any]]] = mapped_column(JSONB)
    meta_json: Mapped[dict[str, Any]] = mapped_column(JSONB)
    actor_user_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("app_user.id", ondelete="SET NULL")
    )
    actor_kind: Mapped[str] = mapped_column(Text)
    client_id: Mapped[str | None] = mapped_column(Text)  # ``pat:<token id>`` for a token
    message: Mapped[str | None] = mapped_column(Text)  # untrusted: written by the actor
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class PendingApproval(Base):
    """AGT-08: an owner-approval action an agent asked for. ``change_json`` is the whole requested
    change (visibility / share_grades / reset_link, or an ``edit``'s ops), applied only by
    ``decide_approval`` (the owner in the web app, or an agent after asking, ADR-013). ``decision``
    ``stale``: an
    approved ``edit`` that no longer applied to the plan, so nothing changed."""

    __tablename__ = "pending_approval"
    __table_args__ = (
        _check_in("action", ("publish", "unlist", "share_grades", "delete", "edit")),
        _check_in("requested_by_kind", ("assistant", "mcp")),
        _check_in("decision", ("approved", "rejected", "stale")),
        Index("ix_pending_approval_plan", "plan_id"),
    )

    id: Mapped[UUID] = mapped_column(
        primary_key=True, default=uuid4, server_default=func.gen_random_uuid()
    )
    plan_id: Mapped[UUID] = mapped_column(ForeignKey("plan.id", ondelete="CASCADE"))
    action: Mapped[str] = mapped_column(Text)
    change_json: Mapped[dict[str, Any]] = mapped_column(JSONB, server_default="{}")
    requested_by_kind: Mapped[str] = mapped_column(Text)
    client_id: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    decided_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    decision: Mapped[str | None] = mapped_column(Text)


class PlanStar(Base):
    """Used from M4 (the gallery)."""

    __tablename__ = "plan_star"

    plan_id: Mapped[UUID] = mapped_column(
        ForeignKey("plan.id", ondelete="CASCADE"), primary_key=True
    )
    user_id: Mapped[UUID] = mapped_column(
        ForeignKey("app_user.id", ondelete="CASCADE"), primary_key=True
    )


class PlanReport(Base):
    """Used from M4 (moderation)."""

    __tablename__ = "plan_report"

    plan_id: Mapped[UUID] = mapped_column(
        ForeignKey("plan.id", ondelete="CASCADE"), primary_key=True
    )
    reporter_id: Mapped[UUID] = mapped_column(
        ForeignKey("app_user.id", ondelete="CASCADE"), primary_key=True
    )
    reason: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class WriteRate(Base):
    """SEC-03: calls per user per one-second bucket, counted here so replicas agree."""

    __tablename__ = "write_rate"
    __table_args__ = (Index("ix_write_rate_bucket", "bucket"),)

    user_id: Mapped[UUID] = mapped_column(
        ForeignKey("app_user.id", ondelete="CASCADE"), primary_key=True
    )
    bucket: Mapped[int] = mapped_column(BigInteger, primary_key=True)  # epoch seconds
    n: Mapped[int] = mapped_column(Integer)


class LlmUsageDaily(Base):
    """COST-02: assistant tokens and their price per user per (UTC) day. The per-user daily cap
    reads one row; the global monthly budget sums ``cost_eur`` over the month
    (``dtuca.api.assistant``). Deleting a user keeps their rows (``user_id`` NULL), so the
    month's spend stays counted."""

    __tablename__ = "llm_usage_daily"
    __table_args__ = (
        UniqueConstraint("user_id", "day", name="uq_llm_usage_daily_user_day"),
        Index("ix_llm_usage_daily_day", "day"),
    )

    id: Mapped[UUID] = mapped_column(
        primary_key=True, default=uuid4, server_default=func.gen_random_uuid()
    )
    user_id: Mapped[UUID | None] = mapped_column(ForeignKey("app_user.id", ondelete="SET NULL"))
    day: Mapped[date] = mapped_column(Date)
    tokens_in: Mapped[int] = mapped_column(BigInteger, server_default="0")
    tokens_out: Mapped[int] = mapped_column(BigInteger, server_default="0")
    cost_eur: Mapped[Decimal] = mapped_column(Numeric(12, 6), server_default="0")


class LlmBudgetAlert(Base):
    """COST-02: one row per (UTC month, threshold %) once its alert went out. The insert that wins
    ``ON CONFLICT DO NOTHING`` sends the alert, so it is sent once even under concurrency."""

    __tablename__ = "llm_budget_alert"

    month: Mapped[date] = mapped_column(Date, primary_key=True)
    threshold: Mapped[int] = mapped_column(SmallInteger, primary_key=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
