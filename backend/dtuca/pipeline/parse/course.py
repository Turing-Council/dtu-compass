"""kurser.dtu.dk course page ``/course/{year}/{code}`` (CAT-01, CAT-07)."""

from html import unescape
from typing import Any, Literal

from selectolax.lexbor import LexborHTMLParser, LexborNode

from dtuca.pipeline.parse.common import collapse, node_text, parse_html, sanitize_html
from dtuca.pipeline.records import CourseRecord, ParseResult, Teacher

# info-table label (lower-cased) -> CourseRecord attribute
_NAMED_ROWS = {
    "danish title": "title_da",
    "point( ects )": "ects_raw",
    "language of instruction": "language_raw",
    "course type": "course_type_raw",
    "schedule": "schedule_raw",
    "location": "location_raw",
    "scope and form": "scope_and_form_raw",
    "duration of course": "duration_raw",
    "date of examination": "exam_date_raw",
    "type of assessment": "assessment_raw",
    "exam duration": "exam_duration_raw",
    "aid": "aid_raw",
    "evaluation": "evaluation_raw",
    "not applicable together with": "not_applicable_together_with_raw",
    "recommended academic prerequisites": "recommended_prerequisites_raw",
    "academic prerequisites": "academic_prerequisites_raw",
    "mandatory prerequisites": "mandatory_prerequisites_raw",
    "previous course": "previous_course_raw",
    "department": "department_raw",
    "home page": "home_page_raw",
    "registration sign up": "sign_up_raw",
}
# section bar label (lower-cased) -> CourseRecord attribute
_NAMED_SECTIONS = {
    "general course objectives": "description_untrusted",
    "learning objectives": "learning_objectives_untrusted",
    "content": "content_untrusted",
    "remarks": "remarks_untrusted",
}
_ROLES: dict[str, Literal["main", "co"]] = {"responsible": "main", "course co-responsible": "co"}


def parse_course_page(html: str) -> ParseResult[CourseRecord]:
    tree = parse_html(html)
    page = tree.css_first("#pagecontents")
    if page is None:
        # kurser.dtu.dk answers 200 with an empty shell for courses not offered that year
        return ParseResult(error="no #pagecontents (course not offered that year, or unknown)")
    headings = [collapse(h.text()) for h in page.css("h2")]
    code, _, title = (headings[0] if headings else "").partition(" ")
    if not code:
        return ParseResult(error="no course heading")

    info = next((b for b in page.css("div.box") if _has_class(b, "information")), None)
    if info is None:
        return ParseResult(error="no course information box")

    # Sections and the red notice are read first: node_text() mutates the tree.
    sections = _sections(b for b in page.css("div.box") if not _has_class(b, "information"))
    highlighted = _highlighted_message(page)
    study_lines = _study_lines(tree)

    fields: dict[str, str] = {}
    teachers: list[Teacher] = []
    for tr in info.css("table tr"):
        tds = tr.css("td")
        if len(tds) != 2:
            continue
        label = collapse(tds[0].text())
        if not label:
            continue
        role = _ROLES.get(label.lower())
        if role:
            teachers.extend(_teachers(tds[1], role))
        value = node_text(tds[1])
        if value is not None:
            fields.setdefault(label, value)

    named: dict[str, Any] = {}
    for label, value in fields.items():
        attr = _NAMED_ROWS.get(label.lower())
        if attr:
            named[attr] = value
    last_updated = sections.pop("last updated", None)
    for label in list(sections):
        attr = _NAMED_SECTIONS.get(label)
        if attr:
            named[attr] = sections.pop(label)

    return ParseResult(
        CourseRecord(
            code=code,
            title_en=title or None,
            academic_year_raw=headings[1] if len(headings) > 1 else None,
            teachers=teachers,
            study_lines=study_lines,
            fields=fields,
            highlighted_message_untrusted=highlighted,
            other_sections_untrusted=sections,
            last_updated_raw=_plain(last_updated),
            **named,
        )
    )


def _has_class(node: LexborNode, name: str) -> bool:
    return name in (node.attributes.get("class") or "").split()


def _plain(sanitised_html: str | None) -> str | None:
    if sanitised_html is None:
        return None
    return collapse(parse_html(sanitised_html).text()) or None


def _sections(boxes: Any) -> dict[str, str]:
    """Free-text blocks: a ``div.bar`` heading followed by loose HTML up to the next bar."""
    out: dict[str, str] = {}
    for box in boxes:
        label: str | None = None
        buf: list[str] = []
        for n in [*box.iter(include_text=True), None]:  # None flushes the last block
            if n is None or (n.tag == "div" and _has_class(n, "bar")):
                body = sanitize_html("".join(buf)) if label else None
                if label and body:
                    out.setdefault(label, body)
                if n is not None:
                    label, buf = collapse(n.text()).lower(), []
            else:
                buf.append(n.html or "")
    return out


def _highlighted_message(page: LexborNode) -> str | None:
    """The red notice: a direct child row of #pagecontents that is neither header nor table."""
    for row in list(page.iter())[1:]:
        if row.css_first("div.information") is None and not row.css_first("div.box"):
            html = sanitize_html(row.inner_html or "")
            if html:
                return html
    return None


def _teachers(cell: LexborNode, role: Literal["main", "co"]) -> list[Teacher]:
    """One person per ``a.menulink`` (name + phone-book profile link); the next ``mailto:``
    link before the following person is their e-mail."""
    out: list[Teacher] = []
    for a in cell.css("a"):
        href = a.attributes.get("href") or ""
        if _has_class(a, "menulink"):
            name = collapse(a.text())
            if name:
                url = unescape(href).strip()
                safe = url if url.lower().startswith(("http://", "https://")) else None
                out.append(Teacher(name=name, role=role, profile_url=safe))
        elif href.lower().startswith("mailto:") and out and out[-1].email is None:
            out[-1] = out[-1].model_copy(update={"email": unescape(href[7:]).strip() or None})
    return out


def _study_lines(tree: LexborHTMLParser) -> list[str] | None:
    """``var lines = ['a','b', ...];`` in an inline script (no regex over page input)."""
    for script in tree.css("script"):
        text = script.text()
        start = text.find("var lines")
        if start < 0:
            continue
        start = text.find("[", start)
        if start < 0:
            continue
        items: list[str] = []
        cur: list[str] | None = None  # None while outside a string literal
        quote = "'"
        i = start + 1
        while i < len(text):
            ch = text[i]
            if cur is None:
                if ch == "]":
                    break
                if ch in "'\"":
                    quote, cur = ch, []
            elif ch == "\\" and i + 1 < len(text):
                i += 1
                cur.append(text[i])
            elif ch == quote:
                items.append(collapse(unescape("".join(cur))))
                cur = None
            else:
                cur.append(ch)
            i += 1
        return [x for x in items if x]
    return None
