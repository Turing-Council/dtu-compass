"""Applying ``edit_plan`` ops to a plan and diffing two versions (PLAN-09, PLAN-10; §5.2).

Pure: the caller hands in the plan (``Doc``), the ops, and two lookups into the catalogue. A batch
is atomic: any structural error (unknown course code, malformed term, unknown ``item_id``, too
many items) rejects the whole batch with every failing op listed (``OpsRejected``). Plan findings
(clashes, prerequisites, ECTS) are never errors here; they are ``validate``'s issues.

Op shapes (``Op.fields`` holds only the keys the caller gave; an empty ``description`` or
``programme`` clears it, ``clear_grade`` clears a grade):
``add {code, start_term, status?, grade?, suggested?}``, ``remove {item_id}``,
``update {item_id, start_term?, status?, grade?, clear_grade?, suggested?}``,
``set_meta {title?, description?, programme?, start_term?, tags?, ects_target?}``,
``replace_items {items: [{code, start_term, item_id?, span_periods?, status?, grade?,
suggested?}]}``. Removing an item that is not there does nothing.
"""

import re
from collections import Counter
from collections.abc import Callable, Mapping, Sequence
from dataclasses import dataclass, replace
from typing import Any

from dtuca.domain.codes import normalise_code
from dtuca.domain.plan import MAX_ITEMS, PlanItem, Status
from dtuca.domain.terms import parse_term

MAX_OPS = 100
_FIELDS = ("code", "start_term", "span_periods", "status", "grade", "suggested")
_ID = re.compile(r"i(\d+)$")
_META_FIELDS = ("title", "description", "programme", "start_term", "tags", "ects_target")
_UPDATABLE = ("start_term", "status", "grade", "suggested")


@dataclass(frozen=True, slots=True)
class Meta:
    title: str
    description: str | None
    programme: str | None
    start_term: str | None
    tags: tuple[str, ...]
    ects_target: int


@dataclass(frozen=True, slots=True)
class Doc:
    meta: Meta
    items: tuple[PlanItem, ...]


@dataclass(frozen=True, slots=True)
class Op:
    type: str
    fields: Mapping[str, Any]


@dataclass(frozen=True, slots=True)
class OpError:
    index: int
    code: str
    message: str
    fix: str


class OpsRejected(Exception):
    def __init__(self, errors: Sequence[OpError]) -> None:
        super().__init__(f"{len(errors)} op(s) failed")
        self.errors = tuple(errors)


@dataclass(frozen=True, slots=True)
class Applied:
    doc: Doc
    new_item_ids: tuple[str, ...]  # of the `add` ops, in order


# --- applying ------------------------------------------------------------------------------


def fresh_ids(taken: set[str]) -> Callable[[], str]:
    """Ids ``i<n>`` above every numeric id in ``taken``: never recycles a removed item's id."""
    top = max((int(m.group(1)) for t in taken if (m := _ID.match(t))), default=0)
    counter = iter(range(top + 1, top + 10_000))

    def next_id() -> str:
        taken_id = f"i{next(counter)}"
        taken.add(taken_id)
        return taken_id

    return next_id


def apply_ops(
    doc: Doc,
    ops: Sequence[Op],
    *,
    known_code: Callable[[str], bool],
    known_programme: Callable[[str], bool],
    span_of: Callable[[str], int],
) -> Applied:
    """The plan after ``ops``, or ``OpsRejected`` naming every op that failed."""
    errors: list[OpError] = []
    if len(ops) > MAX_OPS:
        raise OpsRejected(
            [OpError(0, "too_many_ops", f"{len(ops)} ops given.", f"Send at most {MAX_OPS}.")]
        )
    items = {i.item_id: i for i in doc.items}  # dicts keep insertion order = position
    meta = doc.meta
    new_ids: list[str] = []
    next_id = fresh_ids(set(items))

    def fail(n: int, code: str, message: str, fix: str) -> None:
        errors.append(OpError(n, code, message, fix))

    def code_of(n: int, raw: Any) -> str | None:
        code = normalise_code(raw)
        if code is None:
            fail(n, "invalid_code", f"{raw!r} is not a course code.", "Use codes like 02105.")
        elif not known_code(code):
            fail(
                n,
                "unknown_course",
                f"{code} is not in the catalogue.",
                "Find the code with search_courses or get_courses.",
            )
        else:
            return code
        return None

    def term_of(n: int, raw: Any) -> Any:
        term = parse_term(raw)
        if term is None:
            fail(
                n,
                "invalid_term",
                f"{raw!r} is not a term.",
                "Use YYYY-autumn, YYYY-jan, YYYY-spring, YYYY-jun, YYYY-jul or YYYY-aug.",
            )
        return term

    def build(n: int, f: Mapping[str, Any], item_id: str) -> PlanItem | None:
        code, term = code_of(n, f["code"]), term_of(n, f["start_term"])
        if code is None or term is None:
            return None
        return PlanItem(
            item_id,
            code,
            term,
            f.get("span_periods") or span_of(code),
            Status(f.get("status", "planned")),
            f.get("grade"),
            bool(f.get("suggested", False)),
        )

    for n, op in enumerate(ops):
        f = op.fields
        if op.type == "add":
            item = build(n, f, next_id())
            if item:
                items[item.item_id] = item
                new_ids.append(item.item_id)
        elif op.type == "remove":
            items.pop(f["item_id"], None)
        elif op.type == "update":
            old = items.get(f["item_id"])
            if old is None:
                fail(
                    n,
                    "unknown_item",
                    f"No item {f['item_id']!r} in this plan.",
                    "Use an item_id from get_plan (an earlier op may have removed it).",
                )
                continue
            changes: dict[str, Any] = {k: f[k] for k in _UPDATABLE if k in f}
            if f.get("clear_grade"):
                changes["grade"] = None
            if "start_term" in changes and (t := term_of(n, changes["start_term"])):
                changes["start_term"] = t
            elif "start_term" in changes:
                continue
            if "status" in changes:
                changes["status"] = Status(changes["status"])
            items[old.item_id] = replace(old, **changes)
        elif op.type == "set_meta":
            ch = {k: f[k] for k in _META_FIELDS if k in f}
            if ch.get("start_term") and term_of(n, ch["start_term"]) is None:
                continue
            if ch.get("programme") and not known_programme(ch["programme"]):
                fail(
                    n,
                    "unknown_programme",
                    f"{ch['programme']!r} is not a study line.",
                    "Use a study line code from get_dataset_info.",
                )
                continue
            ch |= {k: ch[k] or None for k in ("description", "programme") if k in ch}
            if "tags" in ch:
                ch["tags"] = tuple(ch["tags"])
            meta = replace(meta, **ch)
        elif op.type == "replace_items":
            taken = {i["item_id"] for i in f["items"] if i.get("item_id")}
            if len(taken) != sum(1 for i in f["items"] if i.get("item_id")):
                fail(n, "duplicate_item_id", "An item_id is used twice.", "Make item_ids unique.")
                continue
            next_id = fresh_ids(taken | set(items))  # not an id the old list used
            built = [build(n, i, i.get("item_id") or next_id()) for i in f["items"]]
            if None not in built:
                items = {i.item_id: i for i in built if i}
        else:  # the input model only lets the five through
            fail(n, "unknown_op", f"Unknown op type {op.type!r}.", "Use add, remove, update, ...")
    if len(items) > MAX_ITEMS:
        fail(
            max(len(ops) - 1, 0),
            "plan_too_large",
            f"The plan would have {len(items)} items.",
            f"A plan holds at most {MAX_ITEMS}: remove some first.",
        )
    if errors:
        raise OpsRejected(errors)
    return Applied(Doc(meta, tuple(items.values())), tuple(new_ids))


# --- diff ----------------------------------------------------------------------------------


@dataclass(frozen=True, slots=True)
class FieldChange:
    field: str
    old: str | None
    new: str | None


@dataclass(frozen=True, slots=True)
class ItemChange:
    item_id: str
    code: str
    changes: tuple[FieldChange, ...]


@dataclass(frozen=True, slots=True)
class Diff:
    added: tuple[PlanItem, ...]
    removed: tuple[PlanItem, ...]
    changed: tuple[ItemChange, ...]
    meta_changed: tuple[str, ...]  # names only: the values may be untrusted text

    @property
    def summary(self) -> str:
        parts = [
            f"{sign}{len(x)} {what}"
            for sign, x, what in (
                ("+", self.added, "added"),
                ("-", self.removed, "removed"),
                ("~", self.changed, "changed"),
            )
            if x
        ]
        if self.meta_changed:
            parts.append("details: " + ", ".join(self.meta_changed))
        return "; ".join(parts) or "no change"


def _text(v: object) -> str | None:
    return None if v is None else str(v)


def _item_changes(a: PlanItem, b: PlanItem, fields: Sequence[str]) -> tuple[FieldChange, ...]:
    return tuple(
        FieldChange(f, _text(getattr(a, f)), _text(getattr(b, f)))
        for f in fields
        if getattr(a, f) != getattr(b, f)
    )


def diff(before: Doc, after: Doc, *, by: str = "item_id") -> Diff:
    """What changed from ``before`` to ``after``. ``by="item_id"`` pairs items of one plan across
    versions; ``by="code"`` pairs the n-th occurrence of each course, to compare two plans."""
    by_id = by == "item_id"
    fields = _FIELDS if by_id else tuple(f for f in _FIELDS if f != "code")

    def keyed(items: Sequence[PlanItem]) -> dict[Any, PlanItem]:
        seen: Counter[str] = Counter()
        out: dict[Any, PlanItem] = {}
        for i in items:
            seen[i.code] += 1
            out[i.item_id if by_id else (i.code, seen[i.code])] = i
        return out

    old, new = keyed(before.items), keyed(after.items)
    changed = [
        ItemChange(b.item_id, b.code, ch)
        for k, a in old.items()
        if (b := new.get(k)) and (ch := _item_changes(a, b, fields))
    ]
    meta = tuple(f for f in _META_FIELDS if getattr(before.meta, f) != getattr(after.meta, f))
    return Diff(
        tuple(v for k, v in new.items() if k not in old),
        tuple(v for k, v in old.items() if k not in new),
        tuple(changed),
        meta,
    )
