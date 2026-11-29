"""``pipeline parity`` reads a release from the database (DQ-02)."""

from collections.abc import Callable, Iterator
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from sqlalchemy import Engine
from sqlalchemy.orm import Session

from dtuca.pipeline import cli
from dtuca.pipeline import parity as p
from dtuca.pipeline.fetch import RawStore
from dtuca.pipeline.run import normalise_and_store
from dtuca.pipeline.sources.v1 import Pin

pytestmark = pytest.mark.db

YEARS = [f"{y}-{y + 1}" for y in range(2021, 2027)]


@pytest.fixture
def session(alembic_cfg: Config, engine: Engine) -> Iterator[Session]:
    command.upgrade(alembic_cfg, "head")
    with Session(engine, expire_on_commit=False) as s:
        yield s


def test_load_release_describes_where_the_data_came_from(
    session: Session, pipeline_store: RawStore, add_v1: Callable[[RawStore], None], v1_pin: Pin
) -> None:
    add_v1(pipeline_store)
    release = normalise_and_store(session, pipeline_store, YEARS, publish_if_valid=True, v1=v1_pin)
    for which in ("current", str(release.release_id)):
        data, info, v1_input = p.load_release(session, which)
        assert data.release_id == release.release_id and data.offerings
        assert not v1_input  # our own saved pages are part of it: v1's table is not its input
        assert "pages fetched from DTU on top of v1" in info["description"]
    with pytest.raises(p.ParityError, match="does not exist"):
        p.load_release(session, "999")


def test_load_release_without_a_published_release(session: Session) -> None:
    with pytest.raises(p.ParityError, match="no release is published"):
        p.load_release(session, "current")


def test_cli_writes_the_report_and_fails_on_an_unexplained_difference(
    session: Session,
    pipeline_store: RawStore,
    add_v1: Callable[[RawStore], None],
    v1_pin: Pin,
    tmp_path: Path,
    capsys: pytest.CaptureFixture[str],
) -> None:
    add_v1(pipeline_store)
    release = normalise_and_store(session, pipeline_store, YEARS, publish_if_valid=True, v1=v1_pin)
    session.commit()
    # One v1 row for a course this release has: every metric disagrees, nothing explains them.
    reference = tmp_path / "course_df.csv"
    reference.write_text(
        "COURSE,NAME,AVERAGE_GRADE,TOTAL_STUDENTS,PERCENT_FAILED\n02105,X,1.23,7,99.9\n",
        encoding="utf-8",
    )
    out = tmp_path / "out"
    code = cli.main(
        [
            *("parity", "--release", str(release.release_id), "--reference", str(reference)),
            *("--out-dir", str(out), "--write-fixture", str(tmp_path / "fx")),
        ]
    )
    assert code == 1
    assert "unexplained=" in capsys.readouterr().out
    assert (out / "report.md").exists() and (out / "report.json").exists()
    assert (tmp_path / "fx" / "reference.csv").exists()
    assert cli.main(["parity", "--release", "latest"]) == 2  # only current or an id
