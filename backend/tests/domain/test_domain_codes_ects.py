import pytest

from dtuca.domain.codes import extract_codes, normalise_code
from dtuca.domain.ects import parse_ects


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("01001", "01001"),
        (" ku181 ", "KU181"),
        ("Ku181", "KU181"),
        ("0100", None),
        ("abcde", None),
        ("0100123", None),
        ("01 01", None),
        ("", None),
        (None, None),
        ("01é01", None),
    ],
)
def test_normalise_code(raw: str | None, expected: str | None) -> None:
    assert normalise_code(raw) == expected


def test_bug04_extract_codes_finds_codes_with_letters() -> None:
    text = "Take 02101 or ku181; also 01001/01003, 02101 again. Not 123456 or words."
    assert extract_codes(text) == ["02101", "KU181", "01001", "01003"]


def test_extract_codes_empty() -> None:
    assert extract_codes(None) == []
    assert extract_codes("") == []


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("7,5", 7.5),
        ("7.5", 7.5),
        ("5", 5.0),
        (" 10 ECTS", 10.0),
        (7.5, 7.5),
        (10, 10.0),
        ("0", None),
        (0, None),
        (-5, None),
        ("abc", None),
        ("", None),
        (None, None),
    ],
)
def test_bug11_ects_decimal_comma(raw: str | float | None, expected: float | None) -> None:
    assert parse_ects(raw) == expected


def test_bug11_ects_comma_is_not_thousands() -> None:
    assert parse_ects("7,5") != 75
