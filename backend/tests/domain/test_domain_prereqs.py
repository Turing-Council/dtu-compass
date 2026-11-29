from dtuca.domain.prereqs import PrereqKind, PrereqParse, parse_prereqs

M, R, L = PrereqKind.MANDATORY, PrereqKind.RECOMMENDED, PrereqKind.LEGACY


def _groups(parse: PrereqParse) -> list[tuple[tuple[str, ...], PrereqKind]]:
    return [(g.codes, g.kind) for g in parse.groups]


def test_alternatives_and_separate_groups_with_recommended_marker() -> None:
    parse = parse_prereqs("01001/01003, 02101. Recommended: 02105")
    assert _groups(parse) == [(("01001", "01003"), M), (("02101",), M), (("02105",), R)]
    assert parse.hints == ()


def test_or_words_in_english_and_danish() -> None:
    assert _groups(parse_prereqs("01001 or 01003")) == [(("01001", "01003"), M)]
    assert _groups(parse_prereqs("01001 eller 01003")) == [(("01001", "01003"), M)]
    assert _groups(parse_prereqs("01001 and 02101")) == [(("01001",), M), (("02101",), M)]


def test_codes_with_letters() -> None:
    assert _groups(parse_prereqs("ku181/KU182")) == [(("KU181", "KU182"), M)]


def test_default_kind_and_markers() -> None:
    assert _groups(parse_prereqs("02101", PrereqKind.LEGACY)) == [(("02101",), L)]
    parse = parse_prereqs("Mandatory: 02101, recommended: 02105", PrereqKind.RECOMMENDED)
    assert _groups(parse) == [(("02101",), M), (("02105",), R)]
    parse = parse_prereqs("Anbefalede forudsætninger: 02101", M)
    assert parse.groups == ()  # unknown marker wording stays a hint, never an edge
    assert [h.text for h in parse.hints] == ["Anbefalede forudsætninger: 02101"]


def test_prose_becomes_hint_never_edge() -> None:
    parse = parse_prereqs("Basic programming skills, 02101. Knowledge of statistics like 02323")
    assert _groups(parse) == [(("02101",), M)]
    assert [h.text for h in parse.hints] == [
        "Basic programming skills",
        "Knowledge of statistics like 02323",
    ]
    assert all(h.kind is M for h in parse.hints)


def test_ambiguous_or_after_comma_is_a_hint() -> None:
    parse = parse_prereqs("02101, 02102 or 02105")
    assert parse.groups == ()
    assert [h.text for h in parse.hints] == ["02101, 02102 or 02105"]


def test_html_bullets_duplicates_and_filler() -> None:
    parse = parse_prereqs("<br />- 01001<br />- 01001<br />- course 02101 (the)")
    assert _groups(parse) == [(("01001",), M), (("02101",), M)]


def test_nothing_values() -> None:
    for text in (None, "", "None", "ingen", "-", "  "):
        assert parse_prereqs(text) == PrereqParse((), ())


def test_three_or_more_alternatives_form_one_group() -> None:
    assert _groups(parse_prereqs("01005 or 01006 or 01015")) == [(("01005", "01006", "01015"), M)]
    assert _groups(parse_prereqs("01001 eller 01003 eller 01005")) == [
        (("01001", "01003", "01005"), M)
    ]
    assert _groups(parse_prereqs("01001 / 01003 / 01005")) == [(("01001", "01003", "01005"), M)]
    assert _groups(parse_prereqs("01001/01003 or 01005")) == [(("01001", "01003", "01005"), M)]


def test_three_and_more_requirements_are_separate_groups() -> None:
    expected = [(("02101",), M), (("02102",), M), (("02105",), M)]
    assert _groups(parse_prereqs("02101 and 02102 and 02105")) == expected
    assert _groups(parse_prereqs("02101 og 02102 og 02105")) == expected


def test_mixed_and_or_precedence_is_a_hint() -> None:
    parse = parse_prereqs("01001 or 01003 and 02101")
    assert parse.groups == ()
    assert [(h.text, h.codes) for h in parse.hints] == [
        ("01001 or 01003 and 02101", ("01001", "01003", "02101"))
    ]


def test_dot_between_codes_or_groups_is_and() -> None:
    """DTU's `.` glued between codes or `)`/`(` means AND, like the word does."""
    assert _groups(parse_prereqs("01904.02326.02312.02324")) == [
        (("01904",), M),
        (("02326",), M),
        (("02312",), M),
        (("02324",), M),
    ]
    assert _groups(parse_prereqs("02312.(02311/02324).02326")) == [
        (("02312",), M),
        (("02311", "02324"), M),
        (("02326",), M),
    ]
    text = "(02002/02003/02100/02101/02102).(01017/01019)"
    assert _groups(parse_prereqs(text, R)) == [
        (("02002", "02003", "02100", "02101", "02102"), R),
        (("01017", "01019"), R),
    ]
    assert _groups(parse_prereqs("01001/01003")) == [(("01001", "01003"), M)]  # still one OR-group
    assert _groups(parse_prereqs("41012 /42012.41010 /42010")) == [
        (("41012", "42012"), M),
        (("41010", "42010"), M),
    ]
    assert _groups(parse_prereqs("KU181.02101")) == [(("KU181",), M), (("02101",), M)]


def test_hints_carry_codes_but_never_edges() -> None:
    parse = parse_prereqs("Knowledge of statistics like 02323 or equivalent")
    assert parse.groups == ()
    assert parse.hints[0].codes == ("02323",)
    assert parse_prereqs("Basic skills").hints[0].codes == ()
