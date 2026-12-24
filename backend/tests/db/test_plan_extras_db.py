"""The thesis on every path a stored plan takes (PLAN-13, CAT-16), and copies of a linked plan that
start without the owner's results (SHR-03)."""

import random
from typing import Any
from uuid import UUID

import pytest
from sqlalchemy import select
from sqlalchemy.orm import Session, sessionmaker

from db.signin import PROGRAMME, add_plan, call, make_snapshot, make_user
from dtuca.db import models as m
from dtuca.tools import registry as reg
from dtuca.tools.registry import ToolError

pytestmark = pytest.mark.db

THESIS = {"start_term": "2029-spring", "ects": 32.5}
COURSE = {"item_id": "a", "code": "01001", "start_term": "2027-autumn"}


@pytest.fixture(autouse=True)
def _no_write_limit(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(reg, "WRITES_PER_SECOND", 10_000)


class Me:
    def __init__(self, f: sessionmaker[Session]) -> None:
        self.f, self.snap = f, make_snapshot()
        self.id, self.token = make_user(f)

    async def __call__(self, tool: str, **args: Any) -> dict[str, Any]:
        out: dict[str, Any] = await call(self.snap, self.f, self.token, tool, **args)
        return out

    async def new(self, **args: Any) -> dict[str, Any]:
        return await self("create_plan", **{"title": "Mine", **args})

    async def link(self, plan: dict[str, Any], **choice: bool) -> str:
        return str((await self("make_plan_link", plan_json=plan, **choice))["url"])

    def row(self, plan_id: str) -> m.Plan:
        with self.f() as s:
            return s.get_one(m.Plan, UUID(plan_id))


@pytest.fixture
def me(factory: sessionmaker[Session]) -> Me:
    return Me(factory)


# --- a copy of a linked plan (SHR-03) --------------------------------

RESULTS: dict[str, Any] = {
    "items": [
        {**COURSE, "status": "passed", "grade": 10, "suggested": True},
        {"item_id": "b", "code": "01002", "start_term": "2028-spring", "status": "failed"},
        {"item_id": "c", "code": "01002", "start_term": "2029-spring", "status": "enrolled"},
    ]
}


def results(out: dict[str, Any]) -> list[tuple[str, str, int | None]]:
    return [(i["item_id"], i["status"], i["grade"]) for i in out["items"]]


async def test_a_plan_from_a_link_starts_as_planned(me: Me) -> None:
    link = await me.link(RESULTS, include_status=True)
    out = await me.new(from_plan_link=link)
    assert results(out) == [("i1", "planned", None), ("i2", "planned", None)]
    assert [i["start_term"] for i in out["items"]] == ["2027-autumn", "2029-spring"]
    assert out["items"][0]["suggested"] is True


async def test_a_link_with_grades_is_accepted_and_only_ones_own_plan_keeps_them(me: Me) -> None:
    link = await me.link(RESULTS, include_grades=True)
    for as_copy in (None, True):
        out = await me.new(from_plan_link=link, as_copy=as_copy)
        assert {(s, g) for _, s, g in results(out)} == {("planned", None)}
    own = await me.new(from_plan_link=link, as_copy=False)
    assert results(own) == [("a", "passed", 10), ("b", "failed", None), ("c", "enrolled", None)]


async def test_as_copy_for_the_other_sources(me: Me) -> None:
    ungraded = {"items": [{k: v for k, v in i.items() if k != "grade"} for i in RESULTS["items"]]}
    saved = await me.new(from_plan_json=ungraded)  # the web app's "save to my account"
    assert [s for _, s, _ in results(saved)] == ["passed", "failed", "enrolled"]
    copy = await me.new(from_plan_json=ungraded, as_copy=True)
    assert [s for _, s, _ in results(copy)] == ["planned", "planned"]
    assert results(await me.new(from_plan_id=saved["plan_id"])) == results(saved)
    assert results(await me.new(from_plan_id=saved["plan_id"], as_copy=True)) == results(copy)
    for source in ("from_shared_slug", "from_template_id"):  # never the owner's results
        with pytest.raises(ToolError) as e:
            await me.new(**{source: "x", "as_copy": False})
        assert e.value.code == "invalid_input"


# --- the thesis on every stored path --------------------------------


async def test_every_source_brings_the_thesis_along(me: Me) -> None:
    plan = {"items": [COURSE], "thesis": THESIS}
    first = await me.new(from_plan_json=plan)
    assert first["thesis"] == THESIS
    assert {"term": "2029-spring", "ects": 32.5, "passed_ects": 0} in first["ects_by_term"]
    assert "thesis_too_early" in {i["code"] for i in first["issues"]}
    assert (await me.new(from_plan_link=await me.link(plan)))["thesis"] == THESIS
    assert (await me.new(from_plan_id=first["plan_id"]))["thesis"] == THESIS

    other, _ = make_user(me.f, name="Someone else")
    shared = add_plan(
        me.f, other, [("01001", "2027-autumn")], visibility="unlisted", slug="s", programme="msc-x"
    )
    template = add_plan(
        me.f, None, [("01001", "2027-autumn")], template_kind="curated", reviewed=True,
        programme="msc-x",
    )  # fmt: skip
    with me.f.begin() as s:
        for p in (shared, template):
            s.get_one(m.Plan, UUID(p)).extras_json = {"thesis": THESIS}
    assert (await me.new(from_shared_slug="s"))["thesis"] == THESIS
    moved = await me.new(from_template_id=template, start_term="2028-autumn")
    assert moved["thesis"] == {"start_term": "2030-spring", "ects": 32.5}  # a year later, as all


async def test_a_plan_without_a_thesis_is_stored_as_before(me: Me) -> None:
    p = await me.new(from_plan_json={"items": [COURSE]})
    assert p["thesis"] is None and me.row(p["plan_id"]).extras_json is None
    with me.f() as s:
        (v,) = s.scalars(select(m.PlanVersion).where(m.PlanVersion.plan_id == UUID(p["plan_id"])))
        assert "extras" not in v.meta_json


async def test_edit_diff_undo_and_export(me: Me) -> None:
    pid = (await me.new(from_plan_json={"items": [COURSE]}))["plan_id"]

    async def edit(*ops: dict[str, Any]) -> dict[str, Any]:
        return await me("edit_plan", plan_id=pid, ops=list(ops), return_plan=True)

    out = await edit({"type": "set_thesis", **THESIS})
    assert out["version"] == 2 and out["plan"]["thesis"] == THESIS
    assert out["diff"]["summary"] == "details: thesis" and out["diff"]["meta_changed"] == []
    assert out["diff"]["extras_changed"] == [
        {"field": "thesis.start_term", "old": None, "new": "2029-spring"},
        {"field": "thesis.ects", "old": None, "new": "32.5"},
    ]
    assert "thesis_too_early" in {i["code"] for i in out["new_issues"]}
    assert (await edit({"type": "set_thesis", **THESIS}))["version"] == 2  # nothing changed

    gone = await edit({"type": "remove_thesis"})
    assert gone["plan"]["thesis"] is None and me.row(pid).extras_json is None
    assert "thesis_too_early" in {i["code"] for i in gone["resolved_issues"]}
    got = await me("get_plan", plan_id=pid, diff_against_version=2)
    assert [c["new"] for c in got["diff"]["extras_changed"]] == [None, None]

    async def restore(version: int, current: int) -> Any:
        args = {"plan_id": pid, "version": version, "expect_version": current}
        await me("restore_plan_version", **args)
        return (await me("get_plan", plan_id=pid))["thesis"]

    assert await restore(2, 3) == THESIS
    assert await restore(1, 4) is None  # a version from before there was one
    assert await restore(2, 5) == THESIS

    twin = await me.new(from_plan_json={"items": [COURSE]})
    d = (await me("get_plan", plan_id=pid, diff_against_plan_id=twin["plan_id"]))["diff"]
    assert d["summary"] == "details: thesis"

    data = (await me("export_my_data"))["data_untrusted"]
    assert [x["extras_json"] for x in data["plans"]] == [{"thesis": THESIS}, None]


async def test_edit_refuses_what_is_not_a_thesis(me: Me) -> None:
    pid = (await me.new(start_term="2027-autumn"))["plan_id"]
    for op, code in (
        ({"type": "set_thesis", "start_term": "2029-spring"}, "invalid_input"),
        ({"type": "set_thesis", "start_term": "2029-spring", "ects": 20}, "invalid_input"),
        ({"type": "remove_thesis", "ects": 30}, "invalid_input"),
        ({"type": "set_thesis", "start_term": "2029-jan", "ects": 30}, "invalid_ops"),
    ):
        with pytest.raises(ToolError) as e:
            await me("edit_plan", plan_id=pid, ops=[op])
        assert e.value.code == code


async def test_a_bachelor_plan_cannot_hold_a_thesis(me: Me) -> None:
    pid = (await me.new(from_plan_json={"items": [], "thesis": THESIS}))["plan_id"]
    with pytest.raises(ToolError) as e:
        await me(
            "edit_plan",
            plan_id=pid,
            ops=[{"type": "set_meta", "programme": PROGRAMME}],
            expect_version=1,
        )
    assert e.value.extra["errors"][0]["code"] == "thesis_not_allowed"
    for source in (
        {"from_plan_id": pid},
        {"from_plan_json": {"items": [], "thesis": THESIS}},
        {"from_plan_link": await me.link({"items": [], "thesis": THESIS})},
    ):
        with pytest.raises(ToolError) as e:
            await me.new(**source, programme=PROGRAMME)
        assert e.value.code == "thesis_not_allowed"


async def test_a_year_that_cannot_be_read_again_is_refused(me: Me) -> None:
    """It was stored as "0-spring", and then no tool could read the plan any more."""
    pid = (await me.new())["plan_id"]
    for op in (
        {"type": "set_thesis", "start_term": "0000-spring", "ects": 30},
        {"type": "add", "code": "01001", "start_term": "0999-spring"},
    ):
        with pytest.raises(ToolError) as e:
            await me("edit_plan", plan_id=pid, ops=[op])
        assert e.value.code == "invalid_ops"
    assert (await me("get_plan", plan_id=pid))["version"] == 1


async def test_random_plans_survive_json_database_and_link_unchanged(me: Me) -> None:
    """JSON -> database -> link -> database, as the student's own plan: the same plan each time."""
    rng = random.Random(5)  # noqa: S311
    keep = ("item_id", "code", "start_term", "span_periods", "status", "grade", "suggested")
    for _ in range(9):
        items = [
            {
                "item_id": f"x{n}",
                "code": rng.choice(("01001", "01002", "02110", "42620")),
                "start_term": rng.choice(("2027-autumn", "2028-jan", "2028-spring")),
                "span_periods": rng.randint(1, 3),
                "status": rng.choice(("planned", "enrolled", "passed", "failed")),
                "grade": rng.choice((None, 12, 0, -3)),
                "suggested": rng.random() < 0.3,
            }
            for n in range(rng.randrange(1, 6))
        ]
        thesis = rng.choice((None, THESIS, {"start_term": "2029-autumn", "ects": 35}))
        ungraded = [{k: v for k, v in i.items() if k != "grade"} for i in items]
        a = await me.new(from_plan_json={"items": ungraded, "thesis": thesis})
        grades = [
            {"type": "update", "item_id": i["item_id"], "grade": i["grade"]}
            for i in items
            if i["grade"] is not None
        ]
        if grades:
            await me("edit_plan", plan_id=a["plan_id"], ops=grades)
        a = await me("get_plan", plan_id=a["plan_id"])
        as_json = {"items": [{k: i[k] for k in keep} for i in a["items"]], "thesis": a["thesis"]}
        assert as_json == {"items": items, "thesis": thesis}
        link = await me.link(as_json, include_grades=True)
        b = await me.new(from_plan_link=link, as_copy=False)
        assert (b["items"], b["thesis"]) == (a["items"], a["thesis"])


# --- set_sharing --------------------------------


def test_set_sharing_can_only_close_a_plan_and_its_schema_says_so() -> None:
    """ADR-017: a value an agent cannot send cannot fail."""
    d = reg.REGISTRY.tools["set_sharing"]
    assert "make_plan_link" in d.description and "approval" not in d.description
    fields = d.input_schema()["properties"]
    allowed = {f: [x for x in fields[f]["anyOf"] if x != {"type": "null"}] for f in
               ("visibility", "share_grades")}  # fmt: skip
    assert [x["const"] for x in allowed["visibility"]] == ["private"]
    assert [x["const"] for x in allowed["share_grades"]] == [False]
    assert set(d.output_model.model_fields) == {
        "status", "plan_id", "visibility", "share_grades", "next_steps"}  # fmt: skip
