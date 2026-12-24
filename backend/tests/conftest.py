import hashlib
import os
from collections.abc import Callable, Iterator, Mapping
from datetime import date
from pathlib import Path

import pytest
import respx
from oidc_mock import ISSUER, MockIssuer
from sqlalchemy import create_engine, make_url, text

from dtuca import auth
from dtuca.catalogue.embeddings import reset_embedder
from dtuca.pipeline.fetch import RawStore
from dtuca.pipeline.fetch.client import FetchRequest
from dtuca.pipeline.fetch.sources import (
    archive_code_page,
    archive_index,
    course_page,
    eval_result,
    eval_search,
    grades_page,
)
from dtuca.pipeline.sources.v1 import files as v1_files

os.environ.pop("SENTRY_DSN", None)  # tests never report


def pytest_configure() -> None:
    """``pytest -n``: DB tests wipe their schema, so every worker has a database of its own."""
    worker, url = os.environ.get("PYTEST_XDIST_WORKER"), os.environ.get("TEST_DATABASE_URL")
    if not worker or not url:
        return
    shared = make_url(url)
    name = f"{shared.database}_{worker}"
    engine = create_engine(shared, isolation_level="AUTOCOMMIT")
    with engine.connect() as conn:
        conn.execute(text(f'DROP DATABASE IF EXISTS "{name}" WITH (FORCE)'))
        conn.execute(text(f'CREATE DATABASE "{name}" TEMPLATE template0'))
    engine.dispose()
    own = shared.set(database=name)
    os.environ["TEST_DATABASE_URL"] = own.render_as_string(hide_password=False)


FIXTURES = Path(__file__).parent / "fixtures" / "pipeline"
V1_FIXTURES = Path(__file__).parent / "fixtures" / "v1"


@pytest.fixture(autouse=True)
def _no_embedding_model(
    request: pytest.FixtureRequest, monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> Iterator[None]:
    """Unit tests never load (or look for) a real model; they install a fake with set_embedder.
    Only tests marked ``model`` see the real ``EMBEDDING_MODEL_DIR``."""
    if not request.node.get_closest_marker("model"):
        monkeypatch.setenv("EMBEDDING_MODEL_DIR", str(tmp_path / "no-models"))
    reset_embedder()
    yield
    reset_embedder()


@pytest.fixture(autouse=True)
def _august_2026(monkeypatch: pytest.MonkeyPatch) -> None:
    """The fixes of a plan check depend on the day (none names a term that has begun), so every
    test has the same one: the last month before autumn 2026."""
    monkeypatch.setattr("dtuca.tools.plans.today", lambda: date(2026, 8, 1))


_DEPARTMENT_ROW = "<tr><td><label>Department</label>"


@pytest.fixture
def fx() -> Callable[[str], str]:
    """Load a saved real page from tests/fixtures/pipeline/."""
    return lambda name: (FIXTURES / name).read_text(encoding="utf-8")


def inject_rows(html: str, rows: Mapping[str, str]) -> str:
    """Add info-table rows (label -> text) to a saved course page, before its Department row."""
    extra = "".join(f"<tr><td><label>{k}</label></td><td>{v}</td></tr>" for k, v in rows.items())
    assert _DEPARTMENT_ROW in html
    return html.replace(_DEPARTMENT_ROW, extra + _DEPARTMENT_ROW, 1)


@pytest.fixture
def pipeline_store(tmp_path: Path, fx: Callable[[str], str]) -> RawStore:
    """A raw store of saved DTU pages, as a small pipeline run would leave it.

    - 02105: 2026-2027 page (with a mandatory-prerequisite and a previous-course row added) and a
      2025-2026 page with other teachers; grades for Summer-2025, an empty Summer-2027, and
      evaluations F22 + F26.
    - 02002: 2025-2026 page only (not offered in the latest year), KU002 and MA100: 2026-2027.
    - 01005: not offered in 2026-2027; its Winter-2024 grades are hidden.
    - KU002 has Winter-2025 grades; 62024 (no course page) has Summer-2025 grades.
    - archive lists for 2026-2027 (prefixes 01 and KU), one evaluation search that resolves to a
      single result (27030).
    """
    store = RawStore(tmp_path / "raw")

    def put(req: FetchRequest, name: str | None = None, *, html: str | None = None) -> None:
        status = 404 if name and "404" in name else 200
        body = html if html is not None else fx(name or "")
        store.save(req.key, req.url, body.encode(), status)

    base = fx("course_02105_2026-2027.html")
    put(
        course_page("2026-2027", "02105"),
        html=inject_rows(
            base,
            # the page's own "Academic prerequisites" row is real; these two are added, with the
            # DTU spelling of 02343's mandatory row (dots = AND)
            {
                "Mandatory Prerequisites": "01904.02326.02312.02324",
                "Previous course": "62024, KU002",
            },
        ),
    )
    older = (
        base.replace("Philip Bille", "Ole Gammel")
        .replace("id=53341", "id=11111")
        .replace("Inge Li Gørtz", "Eva Gammel")
        .replace("id=33225", "id=22222")
    )
    put(course_page("2025-2026", "02105"), html=older)
    put(course_page("2025-2026", "02002"), "course_02002_2026-2027_three_teachers.html")
    put(course_page("2026-2027", "KU002"), "course_KU002_2026-2027_danish_notice.html")
    put(course_page("2026-2027", "MA100"), "course_MA100_2026-2027_danish_pass_fail.html")
    put(course_page("2026-2027", "01005"), "course_01005_2026-2027_not_offered.html")
    put(grades_page("02105", "Summer-2025"), "grades_02105_Summer-2025.html")
    put(grades_page("02105", "Summer-2027"), "grades_02105_Summer-2027_404.html")
    put(grades_page("KU002", "Winter-2025"), "grades_KU002_Winter-2025_mixed_labels.html")
    put(grades_page("01005", "Winter-2024"), "grades_01005_Winter-2024_hidden.html")
    put(grades_page("62024", "Summer-2025"), "grades_62024_Summer-2025_pass_fail.html")
    put(eval_search("02105"), "evals_search_02105.html")
    put(eval_result("/kursus/02105/361181"), "evals_02105_361181_F26.html")
    put(eval_result("/kursus/02105/256615"), "evals_02105_256615_F22.html")
    put(eval_search("27030"), "evals_search_27030_single_result.html")
    put(archive_index("2026-2027"), "archive_index_2026-2027.html")
    put(archive_code_page("2026-2027", "01"), "archive_coursecode_01_2026-2027.html")
    put(archive_code_page("2026-2027", "KU"), "archive_coursecode_KU_2026-2027.html")
    return store


def fixture_pin() -> v1_files.Pin:
    """A manifest for the excerpts in tests/fixtures/v1/ (the real one is for the full files)."""
    return v1_files.Pin(
        v1_files.COMMIT,
        {p.name: hashlib.sha256(p.read_bytes()).hexdigest() for p in sorted(V1_FIXTURES.iterdir())},
    )


def add_v1_fixtures(store: RawStore, pin: v1_files.Pin | None = None) -> None:
    """Save the excerpts of the v1 files (tests/fixtures/v1/) as a fetch of the pin would."""
    pin = pin or fixture_pin()
    for path in sorted(V1_FIXTURES.iterdir()):
        url = pin.url(path.name)
        store.save(url, url, path.read_bytes(), 200)


@pytest.fixture
def v1_pin() -> v1_files.Pin:
    return fixture_pin()


@pytest.fixture
def v1_store(tmp_path: Path) -> RawStore:
    store = RawStore(tmp_path / "v1raw")
    add_v1_fixtures(store)
    return store


@pytest.fixture
def add_v1() -> Callable[[RawStore], None]:
    """``add_v1_fixtures`` for tests in packages that cannot import this module."""
    return add_v1_fixtures


@pytest.fixture
def issuer(monkeypatch: pytest.MonkeyPatch) -> Iterator[MockIssuer]:
    """``OIDC_ISSUER`` pointed at a mock council issuer (discovery + JWKS through respx)."""
    monkeypatch.setenv("OIDC_ISSUER", ISSUER)
    auth._verifier.cache_clear()
    with respx.mock(assert_all_called=False) as router:
        yield MockIssuer(router)
    auth._verifier.cache_clear()
