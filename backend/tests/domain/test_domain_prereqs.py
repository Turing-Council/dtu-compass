import pytest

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


@pytest.mark.parametrize(
    ("text", "groups", "rest"),
    [
        (  # 02451
            "(01001/01002/01003/01004/01005).(02402/02403)."
            "(02002/02101/02102/02525/02631/02632/02633/02692) , Basic course in linear algebra "
            "and calculus, basic knowledge of probability theory or statistics, basic knowledge "
            "of Python",
            [
                ("01001", "01002", "01003", "01004", "01005"),
                ("02402", "02403"),
                ("02002", "02101", "02102", "02525", "02631", "02632", "02633", "02692"),
            ],
            "Basic course in linear algebra and calculus, basic knowledge of probability theory "
            "or statistics, basic knowledge of Python",
        ),
        (  # 02561
            "(01002/01004).(02002/02003/02100/02312/02635) , Programming experience (for "
            "instance Python, Java, C/C++, JavaScript, or Matlab)",
            [("01002", "01004"), ("02002", "02003", "02100", "02312", "02635")],
            "Programming experience (for instance Python, Java, C/C++, JavaScript, or Matlab)",
        ),
        (  # commas between the codes themselves are AND, as everywhere
            "02101, 02105 , Knowledge of statistics or probability theory",
            [("02101",), ("02105",)],
            "Knowledge of statistics or probability theory",
        ),
    ],
)
def test_codes_in_front_of_a_text_with_or_become_groups(
    text: str, groups: list[tuple[str, ...]], rest: str
) -> None:
    parse = parse_prereqs(text, R)
    assert _groups(parse) == [(codes, R) for codes in groups]  # DTU's order
    assert [h.text for h in parse.hints] == [rest]  # one piece, as DTU wrote it


@pytest.mark.parametrize(
    "text",
    [
        # the text offers something else instead of the codes
        "02402 , or a similar course in elementary statistics",
        "02402/02403/02323 , or another introductory course in statistics",
        "10102/10104.10317 , Or corresponding courses",
        "10112 , or equivalent courses",
        "02686 / 02687 , A course in numerical methods or similar scientific computing course",
        "02101 , Programming experience, or a course in Python",
        "02101 , and/or programming experience in Java or C",
        "02101 , Programming experience (or equivalent), in Java or C",
        "01005 eller 01015 , eller tilsvarende kurser",
        # the text takes the demand back
        "02402 or 02403 , recommended but not required",
        "02402 or 02403 , unless you have taken statistics abroad",
        "02402 or 02403 , any other statistics course",
        "02402 or 02403 , but knowledge from elsewhere is accepted",
        "02402 eller 02403 , men det er ikke et krav",
        # codes after the comma: does "or" bind only two of them, or all?
        "02101 , 02102 or 02105",
        "02101 , Python or 02105",
        # not DTU's "codes , text": the comma belongs to the sentence
        "02101, programming experience or an interest in it",
        # the front part is not only codes, or is itself unclear
        "Basic statistics 02402 , Python or R",
        "02101, 02102 or 02105 , Python or R",
    ],
)
def test_an_unclear_sentence_with_or_stays_without_a_group(text: str) -> None:
    parse = parse_prereqs(text)
    assert parse.groups == ()
    assert [h.text for h in parse.hints] == [text]
