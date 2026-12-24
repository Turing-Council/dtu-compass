"""make_plan_link: what it writes is exactly what validate_plan reads (one codec); results only when
asked for (SHR-01)."""

import itertools
import json
import random
import secrets
from typing import Any

import pytest
from catalogue.factories import offering, snapshot

from dtuca.catalogue.snapshot import Snapshot, StudyLineRec
from dtuca.tools import plan_codec
from dtuca.tools import registry as reg
from dtuca.tools.registry import CallerKind, ToolCtx, ToolError


@pytest.fixture
def snap() -> Snapshot:
    return snapshot(
        offering("01001", ects=5.0, offered_periods=("autumn",), slots=("E1A",)),
        offering("01002", ects=7.5, offered_periods=("autumn",), slots=("E1A",)),
        offering("02110", ects=16.0, offered_periods=("autumn",), span_periods=2, slots=("E3A",)),
        study_lines=(StudyLineRec(code="bsc-software-technology", name="ST", level="BSc"),),
        release_id=3,
    )


async def call(snap: Snapshot, name: str, **args: Any) -> dict[str, Any]:
    d = reg.REGISTRY.tools[name]
    ctx = ToolCtx(CallerKind.ANONYMOUS, frozenset(), snap)
    return await reg.invoke(d, ctx, reg.validate_input(d, args))


PLAN = {
    "title": "My first year",
    "description": "Plain text",
    "programme": "bsc-software-technology",
    "start_term": "2027-autumn",
    "tags": ["first-year"],
    "ects_target": 25,
    "items": [
        {"code": "01001", "start_term": "2027-autumn", "status": "passed", "grade": 12},
        {"item_id": "mine", "code": "02110", "start_term": "2027-autumn", "suggested": True},
    ],
}


async def test_the_link_round_trips_through_validate_plan(snap: Snapshot) -> None:
    out = await call(snap, "make_plan_link", plan_json=PLAN, include_status=True)
    assert out["url"].startswith("http://localhost:3000/plan/import#v1.")
    back = await call(snap, "validate_plan", plan_link=out["url"])
    direct = await call(snap, "validate_plan", plan_json=PLAN)
    assert back["plan"] == direct["plan"]  # same normalised plan: titles, terms, spans, ids
    assert back["issues"] == direct["issues"] == out["issues"]
    assert out["release_id"] == 3 and out["issue_counts"] == back["issue_counts"]


def body_of(out: dict[str, Any]) -> dict[str, Any]:
    body: dict[str, Any] = json.loads(plan_codec.unpack(out["url"]))
    return body


async def test_results_are_stripped_and_suggested_is_kept(snap: Snapshot) -> None:
    out = await call(snap, "make_plan_link", plan_json=PLAN)
    body = body_of(out)
    assert all("grade" not in i for i in body["items"])
    assert [i.get("suggested") for i in body["items"]] == [None, True]
    assert [i["status"] for i in body["items"]] == ["planned", "planned"]
    assert (out["includes_status"], out["includes_grades"]) == (False, False)
    assert [i["item_id"] for i in body["items"]] == ["i1", "i2"]  # afresh, not the plan's own
    assert body["items"][1]["span_periods"] == 2  # filled from the course
    assert "12" not in out["url"] and body["ects_target"] == 25


@pytest.mark.parametrize(
    ("choice", "status", "grade"),
    [
        ({}, "planned", None),
        ({"include_status": False, "include_grades": False}, "planned", None),
        ({"include_status": True}, "passed", None),
        ({"include_grades": True}, "passed", 12),  # grades switch the status on
        ({"include_status": False, "include_grades": True}, "passed", 12),
        ({"include_status": True, "include_grades": True}, "passed", 12),
    ],
)
async def test_the_two_choices(
    snap: Snapshot, choice: dict[str, bool], status: str, grade: int | None
) -> None:
    out = await call(snap, "make_plan_link", plan_json=PLAN, **choice)
    first = body_of(out)["items"][0]
    assert (first["status"], first.get("grade")) == (status, grade)
    assert (out["includes_status"], out["includes_grades"]) == (
        status == "passed",
        grade is not None,
    )
    # every reader takes the link, and none gives a grade back
    for tool in ("validate_plan", "export_plan"):
        assert '"grade"' not in json.dumps(await call(snap, tool, plan_link=out["url"]))
    assert '"grade"' not in json.dumps({k: v for k, v in out.items() if k != "url"})


async def test_no_status_or_grade_leaves_without_the_choice(snap: Snapshot) -> None:
    """Every status, grade and retake: the link of a plan with results is the link of that plan
    without them, and its findings do not tell either."""
    states = [("planned", None), ("enrolled", None), ("passed", 7), ("failed", -3)]
    for (s1, g1), (s2, g2) in itertools.product(states, states):
        items = [
            {"item_id": "a", "code": "01001", "start_term": "2027-autumn", "status": s1},
            {"item_id": "b", "code": "02110", "start_term": "2028-autumn", "status": s2},
        ]
        clean = [{**i, "status": "planned"} for i in items]
        items[0]["grade"], items[1]["grade"] = g1, g2  # type: ignore[assignment]
        with_results = await call(snap, "make_plan_link", plan_json={"items": items})
        assert with_results == await call(snap, "make_plan_link", plan_json={"items": clean})
    retake = [
        {"item_id": "a", "code": "01001", "start_term": "2027-autumn", "status": "failed"},
        {"item_id": "b", "code": "01001", "start_term": "2028-autumn", "status": "passed"},
    ]
    out = await call(snap, "make_plan_link", plan_json={"items": retake})
    (left,) = body_of(out)["items"]
    assert (left["item_id"], left["start_term"]) == ("i1", "2028-autumn")  # no gap, no "b"
    kept = await call(snap, "make_plan_link", plan_json={"items": retake}, include_status=True)
    assert [i["status"] for i in body_of(kept)["items"]] == ["failed", "passed"]


def test_the_descriptions_tell_an_assistant_to_wait_for_the_student() -> None:
    d = reg.REGISTRY.tools["make_plan_link"]
    fields = d.input_schema()["properties"]
    for text in (d.description, *(fields[f]["description"] for f in INCLUDES)):
        words = " ".join(text.split())
        assert "only when the student asked for exactly that in this conversation" in words
        assert "never on your own" in words
    assert [fields[f]["default"] for f in INCLUDES] == [False, False]


INCLUDES = ("include_status", "include_grades")

# Made by the code before links could hold a thesis or grades: PLAN, its first item only planned.
OLD_LINK = (
    "v1.eNqVjctqxDAMRX8laJ0U21AG8g-F7ssQXFvjGuIHskwbhvz7KFnNohS6u-ge3XMHjrwizPC2DbdIjYcNLcEIHpu"
    "jWDmWLO37amMeGH9YqkolkE3pePtsbmrlxt-WcGJ0X7msJWxCNbbECyMlwYwyl8l27ilLxTY0mD_gFE6n8DoCOm6LP"
    "AVkmM3rixohMqaDvJ9piV6mopYFV_xhV1op_berVZuXihSLlyV9stwlQl1tzuhhH5_nU8z4JDBaq_8IzC8COfUQsLH"
    "kmanjft0fyKd8vQ"
)


async def test_a_plan_without_a_thesis_gives_the_same_link_as_before(snap: Snapshot) -> None:
    items = [{k: v for k, v in PLAN["items"][0].items() if k not in ("status", "grade")}]  # type: ignore[index]
    plan = {**PLAN, "items": [*items, PLAN["items"][1]]}  # type: ignore[index]
    out = await call(snap, "make_plan_link", plan_json=plan)
    # The bytes before compression: zlib builds may pack the same text differently. Only an id the
    # caller chose is another one now: items are numbered afresh (SHR-01).
    before = plan_codec.unpack(OLD_LINK).replace(b'"mine"', b'"i2"')
    assert plan_codec.unpack(out["url"]) == before
    old = await call(snap, "validate_plan", plan_link=OLD_LINK)
    assert old["plan"]["thesis"] is None and len(old["plan"]["items"]) == 2


async def test_a_thesis_goes_through_every_stateless_path(snap: Snapshot) -> None:
    thesis = {"start_term": "2029-spring", "ects": 32.5}
    plan = {"items": [{"code": "01001", "start_term": "2027-autumn"}], "thesis": thesis}
    out = await call(snap, "make_plan_link", plan_json=plan)
    assert body_of(out)["thesis"] == thesis
    for source in ({"plan_json": plan}, {"plan_link": out["url"]}):
        checked = await call(snap, "validate_plan", **source)
        assert checked["plan"]["thesis"] == thesis
        assert {"term": "2029-spring", "ects": 32.5, "passed_ects": 0} in checked["ects_by_term"]
        (early,) = [i for i in checked["issues"] if i["code"] == "thesis_too_early"]
        assert (early["severity"], early["ects"], early["target"]) == ("warning", 82.5, 15)
        exported = await call(snap, "export_plan", **source)
        assert exported["thesis"] == thesis and "thesis" not in exported["ics"].lower()
        assert any("thesis" in s for s in exported["next_steps"])


@pytest.mark.parametrize("tool", ["validate_plan", "make_plan_link", "export_plan"])
async def test_a_thesis_that_does_not_fit_is_refused(snap: Snapshot, tool: str) -> None:
    good = {"start_term": "2029-spring", "ects": 30}
    for thesis, meta, code in (
        ({**good, "ects": 31}, {}, "invalid_input"),
        ({**good, "start_term": "2029-jan"}, {}, "invalid_plan"),
        (good, {"programme": "bsc-software-technology"}, "thesis_not_allowed"),
    ):
        with pytest.raises(ToolError) as e:
            await call(snap, tool, plan_json={"items": [], "thesis": thesis, **meta})
        assert e.value.code == code and e.value.status == 422
    for programme in (None, "free text", "msc-anything"):
        plan: dict[str, Any] = {"items": [], "thesis": good, "programme": programme}
        assert await call(snap, tool, plan_json=plan)


def random_plan(rng: random.Random) -> dict[str, Any]:
    """A plan JSON with every field written out, results and thesis included."""
    terms = [f"{y}-{p}" for y in (2027, 2028) for p in ("autumn", "jan", "spring", "jun")]
    items = []
    for n in range(rng.randrange(6)):
        item: dict[str, Any] = {
            "item_id": f"x{n}",
            "code": rng.choice(("01001", "01002", "02110")),
            "start_term": rng.choice(terms),
            "span_periods": rng.randint(1, 3),
            "status": rng.choice(("planned", "enrolled", "passed", "failed")),
        }
        if rng.random() < 0.5:
            item["grade"] = rng.choice((12, 7, 0, -3))
        if rng.random() < 0.3:
            item["suggested"] = True
        items.append(item)
    plan: dict[str, Any] = {"title": f"Plan æ {rng.random()}", "ects_target": 25, "items": items}
    if rng.random() < 0.6:
        plan["thesis"] = {
            "start_term": rng.choice(("2029-autumn", "2030-spring")),
            "ects": rng.choice((30, 32.5, 35)),
        }
    return plan


async def test_random_plans_survive_the_link_unchanged(snap: Snapshot) -> None:
    rng = random.Random(13)  # noqa: S311
    for _ in range(60):
        plan = random_plan(rng)
        out = await call(snap, "make_plan_link", plan_json=plan, include_grades=True)
        assert body_of(out) == plan
        again = await call(snap, "make_plan_link", plan_json=body_of(out), include_grades=True)
        assert again == out


async def test_site_url_comes_from_the_environment(
    snap: Snapshot, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("SITE_URL", "https://compass.example/")
    out = await call(snap, "make_plan_link", plan_json={"items": []})
    assert out["url"].startswith("https://compass.example/plan/import#v1.")
    assert out["issues"] == [] and "Fix issues" not in " ".join(out["next_steps"])


async def test_issues_are_reported_but_the_link_is_still_made(snap: Snapshot) -> None:
    plan = {
        "items": [{"code": "01001", "start_term": "2027-autumn"}] * 1
        + [{"code": "01002", "start_term": "2027-autumn"}]
    }
    out = await call(snap, "make_plan_link", plan_json=plan)
    assert {i["code"] for i in out["issues"]} >= {"schedule_clash"}
    assert any("fix_ops" in i for i in out["issues"]) and "Fix issues" in " ".join(
        out["next_steps"]
    )


async def test_a_plan_over_the_compressed_cap_is_refused_with_advice(snap: Snapshot) -> None:
    items = [
        {"item_id": secrets.token_urlsafe(24), "code": "01001", "start_term": "2027-autumn"}
        for _ in range(100)
    ]  # random ids do not compress; a link with the results keeps them
    with pytest.raises(ToolError) as e:
        await call(
            snap,
            "make_plan_link",
            plan_json={"description": secrets.token_urlsafe(1500), "items": items},
            include_status=True,
        )
    assert e.value.code == "plan_too_large" and e.value.status == 422
    assert "compressed" in e.value.message and "Remove items" in e.value.fix


async def test_malformed_input_is_a_structured_error(snap: Snapshot) -> None:
    with pytest.raises(ToolError) as e:
        await call(snap, "make_plan_link", plan_json={"items": [{"code": "01001"}]})
    assert e.value.code == "invalid_input" and "start_term" in e.value.message
    with pytest.raises(ToolError) as e2:
        await call(snap, "make_plan_link", plan_json={"items": [{"code": "x", "start_term": "y"}]})
    assert e2.value.code == "invalid_plan"


def test_codec_round_trip_and_caps() -> None:
    link = plan_codec.pack(b'{"items":[]}')
    assert (
        link.startswith("v1.")
        and plan_codec.unpack("https://x/plan/import#" + link) == b'{"items":[]}'
    )
    with pytest.raises(plan_codec.PlanLinkError, match=r"as JSON"):
        plan_codec.pack(b"x" * (plan_codec.MAX_INFLATED_BYTES + 1))
    with pytest.raises(plan_codec.PlanLinkError, match="compressed"):
        plan_codec.pack(secrets.token_bytes(5000))
    with pytest.raises(plan_codec.PlanLinkError, match="fragment"):
        plan_codec.unpack("nothing")
