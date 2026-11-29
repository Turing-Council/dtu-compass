"""Applying edit_plan ops and diffing versions (PLAN-09, PLAN-10, §5.2): pure."""

import pytest

from dtuca.domain.plan import PlanItem, Status
from dtuca.domain.planedit import (
    Doc,
    Meta,
    Op,
    OpsRejected,
    apply_ops,
    diff,
    fresh_ids,
)
from dtuca.domain.terms import Period, Term

AUTUMN, SPRING = Term(2027, Period.AUTUMN), Term(2028, Period.SPRING)
CODES = {"01001", "01002", "02105"}


def item(item_id: str, code: str = "01001", term: Term = AUTUMN, **kw: object) -> PlanItem:
    return PlanItem(item_id, code, term, **kw)  # type: ignore[arg-type]


def doc(*items: PlanItem, title: str = "Plan") -> Doc:
    return Doc(Meta(title, None, None, None, (), 30), items)


def run(d: Doc, *ops: Op) -> Doc:
    return apply_ops(
        d,
        list(ops),
        known_code=lambda c: c in CODES,
        known_programme=lambda p: p == "bsc-software-technology",
        span_of=lambda c: 2 if c == "02105" else 1,
    ).doc


def rejected(d: Doc, *ops: Op) -> OpsRejected:
    with pytest.raises(OpsRejected) as e:
        run(d, *ops)
    return e.value


def add(code: str = "01002", term: str = "2028-spring", **kw: object) -> Op:
    return Op("add", {"code": code, "start_term": term, **kw})


def test_add_assigns_fresh_ids_and_the_courses_own_span() -> None:
    r = apply_ops(
        doc(item("i1"), item("i7", "01002")),
        [add("02105"), add("01001", "2028-jan", status="passed", grade=10, suggested=True)],
        known_code=lambda c: c in CODES,
        known_programme=lambda p: True,
        span_of=lambda c: 2 if c == "02105" else 1,
    )
    assert r.new_item_ids == ("i8", "i9")
    added = r.doc.items[-2:]
    assert (added[0].code, added[0].span_periods, added[0].status) == ("02105", 2, Status.PLANNED)
    assert (added[1].grade, added[1].suggested, added[1].status) == (10, True, Status.PASSED)
    assert str(added[1].start_term) == "2028-jan"


def test_codes_are_normalised() -> None:
    assert run(doc(), add(" 01002 ")).items[0].code == "01002"


def test_ids_of_removed_items_are_not_recycled_within_a_batch() -> None:
    d = run(doc(item("i1")), Op("remove", {"item_id": "i1"}), add())
    assert d.items[0].item_id == "i2"
    assert fresh_ids({"i3", "x"})() == "i4"


def test_remove_missing_item_is_a_no_op_and_update_changes_only_given_fields() -> None:
    d = doc(item("i1", grade=7), item("i2", "01002"))
    out = run(
        d,
        Op("remove", {"item_id": "gone"}),
        Op("update", {"item_id": "i1", "start_term": "2028-spring", "suggested": True}),
        Op("update", {"item_id": "i2", "status": "passed", "grade": 12}),
    )
    a, b = out.items
    assert (a.start_term, a.grade, a.suggested) == (SPRING, 7, True)
    assert (b.status, b.grade) == (Status.PASSED, 12)
    assert run(d, Op("update", {"item_id": "i1", "clear_grade": True})).items[0].grade is None


def test_ops_run_in_order_so_an_update_after_a_remove_fails() -> None:
    e = rejected(
        doc(item("i1")),
        Op("remove", {"item_id": "i1"}),
        Op("update", {"item_id": "i1", "status": "passed"}),
    )
    assert [(x.index, x.code) for x in e.errors] == [(1, "unknown_item")]


def test_every_failing_op_is_listed_and_nothing_is_applied() -> None:
    d = doc(item("i1"))
    e = rejected(
        d,
        add("99999"),
        add("not a code"),
        add("01002", "someday"),
        Op("update", {"item_id": "nope", "status": "passed"}),
        Op("update", {"item_id": "i1", "start_term": "x"}),
        Op("set_meta", {"start_term": "x"}),
        Op("set_meta", {"programme": "unknown"}),
        add(),  # fine: reported nothing for it
    )
    assert [(x.index, x.code) for x in e.errors] == [
        (0, "unknown_course"),
        (1, "invalid_code"),
        (2, "invalid_term"),
        (3, "unknown_item"),
        (4, "invalid_term"),
        (5, "invalid_term"),
        (6, "unknown_programme"),
    ]
    assert all(x.fix for x in e.errors)
    assert d.items == (item("i1"),)  # the input is never mutated


def test_too_many_items_and_too_many_ops_are_structural() -> None:
    many = doc(*(item(f"i{n}") for n in range(1, 101)))
    assert [x.code for x in rejected(many, add()).errors] == ["plan_too_large"]
    assert [x.code for x in rejected(doc(), *[add()] * 101).errors] == ["too_many_ops"]
    assert len(run(many, Op("remove", {"item_id": "i1"}), add()).items) == 100


def test_set_meta_changes_details_and_empty_text_clears() -> None:
    d = Doc(Meta("T", "about", "bsc-software-technology", "2027-autumn", ("a",), 30), ())
    out = run(
        d,
        Op("set_meta", {"title": "New", "tags": ["x", "y"], "ects_target": 27}),
        Op("set_meta", {"description": "", "programme": ""}),
    )
    assert out.meta == Meta("New", None, None, "2027-autumn", ("x", "y"), 27)
    assert run(d, Op("set_meta", {"programme": "bsc-software-technology"})).meta == d.meta


def test_replace_items_swaps_the_list_and_keeps_given_ids() -> None:
    d = doc(item("i1"), item("i2", "01002"))
    out = run(
        d,
        Op(
            "replace_items",
            {
                "items": [
                    {"item_id": "i2", "code": "02105", "start_term": "2028-spring"},
                    {"code": "01001", "start_term": "2027-autumn", "status": "enrolled"},
                ]
            },
        ),
    )
    assert [(i.item_id, i.code, i.span_periods) for i in out.items] == [
        ("i2", "02105", 2),
        ("i3", "01001", 1),
    ]
    assert out.items[1].status is Status.ENROLLED
    dup = [{"item_id": "a", "code": "01001", "start_term": "2027-autumn"}] * 2
    assert rejected(d, Op("replace_items", {"items": dup})).errors[0].code == "duplicate_item_id"
    bad = [{"code": "99999", "start_term": "2027-autumn"}]
    assert rejected(d, Op("replace_items", {"items": bad})).errors[0].code == "unknown_course"


def test_unknown_op_type_is_reported() -> None:
    assert rejected(doc(), Op("explode", {})).errors[0].code == "unknown_op"


def test_diff_by_item_id_lists_added_removed_changed_and_meta() -> None:
    before = doc(item("i1"), item("i2", "01002"), item("i3", "02105"))
    after = Doc(
        Meta("Renamed", None, None, None, (), 30),
        (item("i1", term=SPRING, grade=9), item("i3", "02105"), item("i4", "01002")),
    )
    d = diff(before, after)
    assert [i.item_id for i in d.added] == ["i4"]
    assert [i.item_id for i in d.removed] == ["i2"]
    assert [(c.item_id, [(f.field, f.old, f.new) for f in c.changes]) for c in d.changed] == [
        ("i1", [("start_term", "2027-autumn", "2028-spring"), ("grade", None, "9")])
    ]
    assert d.meta_changed == ("title",)
    assert d.summary == "+1 added; -1 removed; ~1 changed; details: title"
    assert diff(before, before).summary == "no change"


def test_diff_by_code_compares_two_plans_with_other_item_ids() -> None:
    a = doc(item("i1"), item("i2", "01002"), item("i3", "01002"))
    b = doc(item("x1", term=SPRING), item("x2", "01002"))
    d = diff(a, b, by="code")
    assert [i.code for i in d.removed] == ["01002"]  # the second 01002 only
    assert [(c.item_id, c.changes[0].field) for c in d.changed] == [("x1", "start_term")]
    assert not d.added
