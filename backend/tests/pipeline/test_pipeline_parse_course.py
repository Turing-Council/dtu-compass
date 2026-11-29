from collections.abc import Callable

from dtuca.pipeline.parse import parse_course_page
from dtuca.pipeline.parse.common import sanitize_html

Fx = Callable[[str], str]


def test_course_02105_named_fields_and_raw_values(fx: Fx) -> None:
    result = parse_course_page(fx("course_02105_2026-2027.html"))
    assert result.record is not None
    r = result.record
    assert (r.code, r.title_en, r.academic_year_raw) == (
        "02105",
        "Algorithms and Data Structures 1",
        "2026/2027",
    )
    assert r.title_da == "Algoritmer og datastrukturer 1"
    assert r.ects_raw == "5"  # a string, not a number
    assert r.schedule_raw == "Spring F2B (Thurs 8-12)"
    assert r.evaluation_raw == "7 step scale , external examiner"
    assert r.not_applicable_together_with_raw == "02326"
    assert r.last_updated_raw == "04. maj, 2026"
    assert r.course_type_raw == "BSc\nOffered as a single course"
    # every info-table row is kept, including the ones with named attributes
    assert r.fields["Point( ECTS )"] == "5"
    assert r.fields["Date of examination"] == "F2B"
    assert "Responsible" in r.fields
    # fields that this page does not have are None, never a placeholder string (CAT-11)
    assert r.previous_course_raw is None
    assert r.highlighted_message_untrusted is None


def test_course_teachers_from_year_page_with_roles(fx: Fx) -> None:
    r = parse_course_page(fx("course_02105_2026-2027.html")).record
    assert r is not None
    assert [(t.name, t.role, t.email) for t in r.teachers] == [
        ("Philip Bille", "main", "phbi@dtu.dk"),
        ("Inge Li Gørtz", "co", "inge@dtu.dk"),
    ]
    assert r.teachers[0].profile_url == (
        "http://www.dtu.dk/Service/Telefonbog.aspx?id=53341&type=person&lg=showcommon"
    )


def test_course_three_teachers_in_two_cells(fx: Fx) -> None:
    r = parse_course_page(fx("course_02002_2026-2027_three_teachers.html")).record
    assert r is not None
    assert [(t.name, t.role) for t in r.teachers] == [
        ("Vedrana Andersen Dahl", "main"),
        ("Morten Rieger Hannemose", "co"),
        ("Jakob Sauer Jørgensen", "co"),
    ]
    assert r.teachers[2].email == "jakj@dtu.dk"


def test_course_code_with_letters_danish_only_with_notice(fx: Fx) -> None:
    r = parse_course_page(fx("course_KU002_2026-2027_danish_notice.html")).record
    assert r is not None
    assert r.code == "KU002"
    assert r.language_raw == "Danish"
    assert r.highlighted_message_untrusted is not None
    assert "Restricted to first semester students" in r.highlighted_message_untrusted
    # a teacher without e-mail still gets a profile link; the second cell has two people
    assert [(t.name, t.role, t.email is None) for t in r.teachers] == [
        ("Andreas Mæchel Fritzen", "main", True),
        ("Kaj-Åge Henneberg", "co", False),
        ("Line Juul Larsen", "co", False),
    ]
    assert r.fields["Participants restrictions"] == "Maximum: 120"
    assert r.fields["External Institution"].startswith("Faculty of Health")


def test_course_pass_fail_and_decimal_ects(fx: Fx) -> None:
    r = parse_course_page(fx("course_MA100_2026-2027_danish_pass_fail.html")).record
    assert r is not None
    assert r.code == "MA100"
    assert r.ects_raw == "2,5"
    assert r.evaluation_raw == "pass / not pass , internal examiner"
    assert r.course_type_raw == "BEng"


def test_course_study_lines_from_js_array(fx: Fx) -> None:
    r = parse_course_page(fx("course_MA100_2026-2027_danish_pass_fail.html")).record
    assert r is not None
    assert r.study_lines == [
        "Mandatory course (B Eng), Naval Architecture and Maritime Engineering"
    ]
    r2 = parse_course_page(fx("course_02105_2026-2027.html")).record
    assert r2 is not None and r2.study_lines is not None
    assert "Technology Core Courses, Cybertechnology" in r2.study_lines


def test_course_study_lines_handle_escapes_and_missing_script() -> None:
    page = (
        '<div id="pagecontents"><div class="row"><h2>X1 T</h2></div>'
        '<div class="row"><div class="box information"><table><tr><td><label>Aid</label></td>'
        "<td>x</td></tr></table></div></div></div>"
    )
    r = parse_course_page(page).record
    assert r is not None and r.study_lines is None  # no script -> None, not []
    with_script = page + "<script>var lines = ['A \\'b\\'','C &amp; D', ];</script>"
    r = parse_course_page(with_script).record
    assert r is not None and r.study_lines == ["A 'b'", "C & D"]


def test_course_free_text_is_sanitised(fx: Fx) -> None:
    r = parse_course_page(fx("course_02105_2026-2027.html")).record
    assert r is not None
    assert r.learning_objectives_untrusted is not None
    assert "<ul>" in r.learning_objectives_untrusted
    assert "Apply asymptotic analysis" in r.learning_objectives_untrusted
    assert r.other_sections_untrusted.keys() == {"course literature"}
    for text in (r.description_untrusted, r.content_untrusted, r.learning_objectives_untrusted):
        assert text is not None and "<div" not in text and "class=" not in text


def test_sanitize_html_allow_list() -> None:
    dirty = (
        '<p onclick="x()">Hi <b>there</b><script>alert(1)</script>'
        '<a href="javascript:alert(1)">bad</a> <a href="https://dtu.dk" target="_blank" '
        'style="color:red">ok</a><img src=x onerror=alert(1)><iframe src="//evil"></iframe>'
        "<table><tr><td>t</td></tr></table></p>"
    )
    out = sanitize_html(dirty)
    assert out is not None
    for banned in (
        "script",
        "onclick",
        "javascript:",
        "<img",
        "iframe",
        "style",
        "target",
        "<table",
    ):
        assert banned not in out
    assert '<a href="https://dtu.dk" rel="noopener">ok</a>' in out
    assert "<b>there</b>" in out
    assert sanitize_html("   ") is None


def test_course_not_offered_page_is_a_failure_value(fx: Fx) -> None:
    result = parse_course_page(fx("course_01005_2026-2027_not_offered.html"))
    assert not result.ok and result.record is None
    assert result.error is not None and "pagecontents" in result.error


def test_course_cookie_priming_page_is_a_failure_value(fx: Fx) -> None:
    assert not parse_course_page(fx("course_cookie_priming_page.html")).ok


def test_teacher_profile_url_is_only_kept_for_http_and_https() -> None:
    def page(href: str) -> str:
        return (
            '<div id="pagecontents"><div class="row"><h2>X1 T</h2></div><div class="row">'
            '<div class="box information"><table><tr><td><label>Responsible</label></td><td>'
            f'<a class="menulink" href="{href}">Ann</a></td></tr></table></div></div></div>'
        )

    for bad in ("javascript:alert(1)", "JavaScript:alert(1)", "data:text/html,x", "/relative"):
        r = parse_course_page(page(bad)).record
        assert r is not None and r.teachers[0].name == "Ann" and r.teachers[0].profile_url is None
    r = parse_course_page(page("https://www.dtu.dk/p?id=1&amp;x=2")).record
    assert r is not None and r.teachers[0].profile_url == "https://www.dtu.dk/p?id=1&x=2"
