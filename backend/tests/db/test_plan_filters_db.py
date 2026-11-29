"""plan_id on search_courses and recommend_courses: the owner's stored plan, on /mcp only."""

import json
from typing import Any

import pytest
from sqlalchemy.orm import Session, sessionmaker

from db.signin import add_plan, call, make_snapshot, make_user, mcp_client
from dtuca.catalogue.snapshot import Snapshot
from dtuca.tools.registry import ToolError

pytestmark = pytest.mark.db

FILTER = {"fits_terms": ["2027-autumn", "2028-spring"], "prereqs_met": True}


@pytest.fixture
def snap() -> Snapshot:
    return make_snapshot()


def fits(out: dict[str, Any]) -> dict[str, list[str]]:
    return {i["code"]: i["fits_terms"] for i in out["items"]}


async def test_the_owner_filters_by_a_stored_plan(
    snap: Snapshot, factory: sessionmaker[Session]
) -> None:
    uid, token = make_user(factory)
    pid = add_plan(factory, uid, [("01001", "2027-autumn")])
    out = await call(snap, factory, token, "search_courses", filter=FILTER, plan_id=pid)
    assert fits(out) == {
        "01002": ["2028-spring"],  # 01001 is planned; its F1A slot is free
        "02105": ["2028-spring"],  # needs 01001, planned in 2027-autumn
        "02110": ["2027-autumn", "2028-spring"],
    }


async def test_another_users_plan_is_a_404_and_a_token_without_plans_read_is_refused(
    snap: Snapshot, factory: sessionmaker[Session]
) -> None:
    uid, _ = make_user(factory)
    pid = add_plan(factory, uid, [("01001", "2027-autumn")])
    _, other = make_user(factory, name="Someone else")
    with pytest.raises(ToolError) as e:
        await call(snap, factory, other, "search_courses", filter=FILTER, plan_id=pid)
    assert (e.value.status, e.value.code) == (404, "plan_not_found")
    _, write_only = make_user(factory, ("plans:write",))
    with pytest.raises(ToolError) as e:
        await call(snap, factory, write_only, "search_courses", filter=FILTER, plan_id=pid)
    assert (e.value.status, e.value.code) == (401, "auth_required")


async def test_over_mcp_search_and_recommend_read_the_plan_id_of_the_token_holder(
    snap: Snapshot, factory: sessionmaker[Session]
) -> None:
    uid, token = make_user(factory)
    pid = add_plan(factory, uid, [("01001", "2027-autumn")])
    async with mcp_client(snap, factory, token) as c:
        r = await c.call_tool("search_courses", {"filter": FILTER, "plan_id": pid})
        assert not r.is_error and r.structured_content
        assert set(fits(r.structured_content)) == {"01002", "02105", "02110"}
        # no embeddings in this snapshot: recommend refuses after the plan was resolved
        rec = await c.call_tool(
            "recommend_courses", {"basket_codes": ["01001"], "filter": FILTER, "plan_id": pid}
        )
        assert json.loads(rec.content[0].text)["code"] == "embeddings_unavailable"  # type: ignore[union-attr]


async def test_the_public_endpoint_never_reads_a_stored_plan(
    snap: Snapshot, factory: sessionmaker[Session]
) -> None:
    from catalogue.course_fixtures import FixedSnapshot
    from catalogue.course_fixtures import mcp_client as public_client

    uid, _ = make_user(factory)
    pid = add_plan(factory, uid, [("01001", "2027-autumn")])
    async with public_client(FixedSnapshot(snap), sessions=factory) as c:
        r = await c.call_tool("search_courses", {"filter": FILTER, "plan_id": pid})
    assert r.is_error and json.loads(r.content[0].text)["code"] == "auth_required"  # type: ignore[union-attr]
