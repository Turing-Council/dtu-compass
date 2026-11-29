"""Open-data export (CAT-14, #50): determinism, CSV schema, datapackage, publish gate."""

import csv
import gzip
import io
import json
from datetime import date
from pathlib import Path

import pytest
from catalogue.factories import offering, stats

from dtuca.catalogue.payloads import CourseText
from dtuca.catalogue.snapshot import DataAsOf, SnapshotData, TermStatRec
from dtuca.pipeline import cli, opendata

DOC = Path(__file__).parents[3] / "docs" / "data" / "open-dataset.md"
V1 = {"v1": {"repo": "https://github.com/JonatanRasmussen/dtu-course-browser", "commit": "8e71e43"}}


def _data() -> SnapshotData:
    html = CourseText(description="<p>Learn <b>maths</b></p><ul><li>one</li></ul>")
    return SnapshotData(
        release_id=7,
        data_as_of=DataAsOf(info=date(2026, 1, 5), grades=date(2026, 2, 1)),
        offerings=(
            offering("01002", ects=7.5, discontinued=True),
            offering(
                "01001",
                ects=5.0,
                level=("BSc", "MSc"),
                text=html,
                stats=stats(avg=8.0, fail=10.0),
            ),
            offering("01001", year="2024-2025", ects=5.0),
        ),
        term_stats=(
            TermStatRec(
                code="01001", term="2025-autumn", grade_counts=(1, 2, 3, 4, 5, 6, 7, 8, 9, 10)
            ),
            TermStatRec(code="01001", term="2024-autumn", grades_hidden=True),
        ),
    )


def test_deterministic(tmp_path: Path) -> None:
    a = opendata.build_files(_data(), V1)
    assert a == opendata.build_files(_data(), V1)
    opendata.write_opendata(_data(), V1, tmp_path)
    assert {p.name for p in tmp_path.iterdir()} == set(a)
    assert all((tmp_path / n).read_bytes() == b for n, b in a.items())


def test_csv_schema_nulls_and_plain_text() -> None:
    rows = list(csv.reader(io.StringIO(opendata.courses_csv(_data()).decode())))
    assert rows[0] == [c.name for c in opendata.COLUMNS]
    assert [r[0] for r in rows[1:]] == ["01001"]  # discontinued 01002 and the old year are out
    row = dict(zip(rows[0], rows[1], strict=True))
    assert row["academic_year"] == "2025-2026"
    assert row["ects"] == "5.0" and row["avg_grade"] == "8.0"
    assert row["pass_pct"] == "90.0"  # noqa: S105
    assert row["level"] == "BSc; MSc"
    assert row["title_da"] == "" and row["campus"] == ""  # null is an empty cell
    assert row["description_untrusted"] == "Learn maths\none"
    for cell in rows[1]:
        assert "<" not in cell and cell not in ("None", "null")


def test_jsonl_has_every_offering_with_term_history() -> None:
    raw = gzip.decompress(opendata.courses_jsonl_gz(_data()))
    lines = [json.loads(x) for x in raw.splitlines()]
    assert [(x["code"], x["academic_year"]) for x in lines] == [
        ("01001", "2024-2025"),
        ("01001", "2025-2026"),
        ("01002", "2025-2026"),
    ]
    by_year = {x["academic_year"]: x for x in lines if x["code"] == "01001"}
    assert [t["term"] for t in by_year["2025-2026"]["terms"]] == ["2025-autumn"]
    assert by_year["2025-2026"]["terms"][0]["grade_counts"]["g12"] == 1
    assert [t["term"] for t in by_year["2024-2025"]["terms"]] == ["2024-autumn"]
    assert by_year["2025-2026"]["text_untrusted"]["description"] == "Learn maths\none"
    assert by_year["2025-2026"]["title_da"] is None


def test_datapackage_structure() -> None:
    files = opendata.build_files(_data(), V1, cleared=True)
    pkg = json.loads(files[opendata.DATAPACKAGE_NAME])
    assert pkg["licenses"][0]["name"] == "CC-BY-4.0"
    assert pkg["version"] == "7" and pkg["dataAsOf"]["info"] == "2026-01-05"
    assert pkg["dataAsOf"]["evaluations"] is None
    assert any("kurser.dtu.dk" in s["path"] for s in pkg["sources"])
    assert any(s.get("version") == "8e71e43" for s in pkg["sources"])
    csv_res, jsonl_res = pkg["resources"]
    names = [f["name"] for f in csv_res["schema"]["fields"]]
    assert names == [c.name for c in opendata.COLUMNS]
    assert {f["type"] for f in csv_res["schema"]["fields"]} <= {"string", "number", "integer"}
    assert csv_res["schema"]["primaryKey"] in names
    for res in (csv_res, jsonl_res):
        assert res["bytes"] == len(files[res["path"]])
    assert b"CC-BY-4.0" in files[opendata.README_NAME]
    assert b"kurser.dtu.dk" in files[opendata.README_NAME]


def test_no_v1_source_without_v1() -> None:
    pkg = json.loads(opendata.build_files(_data(), {})[opendata.DATAPACKAGE_NAME])
    assert len(pkg["sources"]) == 1


def test_schema_doc_lists_every_column() -> None:
    doc = DOC.read_text()
    assert [c.name for c in opendata.COLUMNS if f"`{c.name}`" not in doc] == []


def test_publish_gate() -> None:
    with pytest.raises(opendata.PublishBlocked, match="#58"):
        opendata.check_publishable(V1, {})
    with pytest.raises(opendata.PublishBlocked):
        opendata.check_publishable(V1, {"OPENDATA_PUBLISH_V1": "false"})
    opendata.check_publishable(V1, {"OPENDATA_PUBLISH_V1": "true"})
    opendata.check_publishable({}, {})  # no v1 rows: nothing to gate


def test_cli_registers_opendata() -> None:
    args = cli._build_parser().parse_args(["opendata", "--out", "x", "--for-publish"])
    assert args.command == "opendata" and args.for_publish and args.release == "current"


def test_ungated_v1_export_does_not_claim_the_licence() -> None:
    files = opendata.build_files(_data(), V1)
    pkg = json.loads(files[opendata.DATAPACKAGE_NAME])
    assert pkg["licenses"][0]["name"] == "licence-pending"
    assert b"#58" in files[opendata.README_NAME] and b"CC-BY-4.0" not in files[opendata.README_NAME]
    plain = json.loads(opendata.build_files(_data(), {})[opendata.DATAPACKAGE_NAME])
    assert plain["licenses"][0]["name"] == "CC-BY-4.0"


def test_text_of_joins_inline_and_breaks_blocks() -> None:
    t = opendata.text_of
    assert t("<p>Use <b>Python</b> and <i>R</i>, e.g. x<sub>2</sub>.</p>") == (
        "Use Python and R, e.g. x2."
    )
    assert t("<p>One</p><p>Two<br>three</p><ul><li>a</li><li>b</li></ul>") == (
        "One\nTwo\nthree\na\nb"
    )
    assert t('<p>See <a href="https://x.dk">the page</a> (https://x.dk) now</p>') == (
        "See the page now"
    )
    assert t("<p>  </p>") is None and t(None) is None


def test_csv_formula_injection_only_in_text_columns() -> None:
    data = SnapshotData(
        release_id=1,
        data_as_of=DataAsOf(),
        offerings=tuple(
            offering(
                f"0100{i}",
                title_en=p + "x",
                text=CourseText(content=f"<p>{p}1+1</p>"),
                stats=stats(avg=-3.0, fail=0.0),
            )
            for i, p in enumerate(["=", "+", "-", "@", "\t"])
        ),
    )
    rows = list(csv.DictReader(io.StringIO(opendata.courses_csv(data).decode())))
    assert [r["title_en"][0] for r in rows] == ["'"] * 5
    assert all(r["content_untrusted"].startswith("'") for r in rows[:4])
    assert all(r["avg_grade"] == "-3.0" for r in rows)  # numbers stay numbers
    assert rows[0]["code"] == "01000"
