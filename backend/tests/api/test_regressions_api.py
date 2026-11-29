"""Regression tests for the v1 bugs of requirements §5 that live at the API (DQ-03): #4 (lookup)
and #16. The index is docs/parity/regressions.md."""

import pytest
from catalogue.course_fixtures import FixedSnapshot
from catalogue.factories import offering, snapshot
from fastapi.testclient import TestClient

from dtuca.api.app import create_app


@pytest.fixture
def client() -> TestClient:
    return TestClient(create_app(FixedSnapshot(snapshot(offering("KU181"), offering("02105")))))


@pytest.mark.parametrize("code", ["KU181", "ku181", " Ku181 "])
def test_bug04_course_lookup_is_case_insensitive(client: TestClient, code: str) -> None:
    """v1's ``/course/<id>`` was case-sensitive and the search box wanted exactly 5 characters."""
    r = client.get("/api/v1/get_courses", params={"codes": code})
    assert r.status_code == 200
    assert [c["code"] for c in r.json()["courses"]] == ["KU181"]


def test_bug16_unknown_course_is_404_not_200(client: TestClient) -> None:
    r = client.get("/api/v1/get_courses", params={"codes": "99999"})
    assert r.status_code == 404
    assert r.json()["code"] == "course_not_found" and r.headers["cache-control"] == "no-store"


@pytest.mark.parametrize(
    ("method", "url", "status"),
    [
        ("get", "/api/v1/get_courses?codes=99999", 404),
        ("get", "/api/v1/get_courses", 422),  # a required parameter is missing
        ("get", "/api/v1/search_courses?sort=nope", 422),
        ("get", "/api/v1/search_courses?cursor=nonsense!!", 422),
        ("get", "/api/v1/nope", 404),
        ("post", "/api/v1/get_dataset_info", 405),
    ],
)
def test_bug16_every_error_is_json_with_an_error_status(
    client: TestClient, method: str, url: str, status: int
) -> None:
    """Errors never came back as a 200 with an error in the body."""
    r = getattr(client, method)(url)
    assert r.status_code == status
    assert r.headers["content-type"].startswith("application/json")
    assert {"code", "message"} <= set(r.json())


def test_bug16_no_snapshot_is_503_not_200() -> None:
    r = TestClient(create_app(FixedSnapshot(None))).get("/api/v1/get_dataset_info")
    assert r.status_code == 503 and r.json()["code"] == "not_ready"
