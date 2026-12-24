"""Free text to filters by keyword rules (SRCH-01/02)."""

import pytest

from dtuca.domain.intent import LIGHT_WORKLOAD_MAX, WELL_RATED_MIN, parse_intent
from dtuca.domain.metrics import METRIC_LIMITS


def fields(text: str) -> dict[str, list[str | float]]:
    out: dict[str, list[str | float]] = {}
    for c in parse_intent(text).chips:
        out.setdefault(c.field, []).append(c.value)
    return out


def test_the_example_sentence() -> None:
    i = parse_intent("something with ML, not too heavy, autumn, fits my Tuesday")
    assert i.query == "ML"
    assert fields("something with ML, not too heavy, autumn") == {
        "workload_max": [LIGHT_WORKLOAD_MAX],
        "periods": ["autumn"],
    }
    # Which slots are busy is in the plan, not in the sentence: said, not guessed.
    assert i.needs_plan and i.unmatched == ["fits my Tuesday"]
    assert not any(c.field == "exclude_days" for c in i.chips)


def test_the_filters_use_the_limits_of_the_words_light_and_high() -> None:
    # SRCH-02, CRS-02: a search for "light" or "well rated" and the word on a course agree.
    assert fields("light workload") == {"workload_max": [METRIC_LIMITS["workload"].low_max]}
    assert fields("highly rated") == {"rating_min": [METRIC_LIMITS["rating"].high_min]}
    assert fields("light workload") == {"workload_max": [3.1]}
    assert fields("well rated") == {"rating_min": [4.2]}


def test_chips_keep_the_words_they_came_from() -> None:
    chips = parse_intent("highly rated deep learning in English, no Fridays").chips
    assert {(c.field, c.value, c.text) for c in chips} == {
        ("rating_min", WELL_RATED_MIN, "highly rated"),
        ("languages", "English", "in English"),
        ("exclude_days", "fri", "no Fridays"),
    }


def test_danish_and_levels() -> None:
    assert fields("kurser på dansk i efterår, bachelor") == {
        "languages": ["Danish"],
        "periods": ["autumn"],
        "levels": ["BSc"],
    }
    assert fields("msc courses in january and spring")["periods"] == ["jan", "spring"]


def test_no_topic_means_no_query_and_repeats_are_one_chip() -> None:
    assert parse_intent("Something not too heavy please").query is None
    assert fields("light workload and low workload") == {"workload_max": [LIGHT_WORKLOAD_MAX]}


def test_study_line_and_plan_phrases_are_flagged_not_guessed() -> None:
    i = parse_intent("robotics in my study line that fits my plan")
    assert i.query == "robotics" and i.needs_plan and i.unmatched == ["in my study line"]


def test_regex_metacharacters_in_the_text_are_inert() -> None:
    assert parse_intent("(a+)+$ [ .* ").query is not None


def test_topic_words_are_not_eaten_as_filters() -> None:
    for text in (
        "speed of light and optics",
        "easy-to-use interfaces",
        "best practices",
        "fall of rome",
    ):
        i = parse_intent(text)
        assert i.chips == [] and i.query is not None, text
    assert parse_intent("speed of light and optics").query == "speed light optics"


def test_danish_filler_and_negated_day() -> None:
    i = parse_intent("kurser på dansk i efterår")
    assert i.query is None and fields("kurser på dansk i efterår") == {
        "languages": ["Danish"],
        "periods": ["autumn"],
    }
    j = parse_intent("noget om robotter, ikke om fredagen, ikke for tung")
    assert j.query == "robotter"
    assert fields("noget om robotter, ikke om fredagen, ikke for tung") == {
        "exclude_days": ["fri"],
        "workload_max": [LIGHT_WORKLOAD_MAX],
    }
    # Neuter and adjective forms, as Danes write them (found by the launch-kit check).
    for text in ("ikke for tungt", "ikke for svært", "lav arbejdsbyrde", "let arbejdsbyrde"):
        assert fields(f"maskinlæring, {text}") == {"workload_max": [LIGHT_WORKLOAD_MAX]}, text


@pytest.mark.parametrize(
    ("text", "periods"),
    [
        ("i foråret", ["spring"]),
        ("til foråret", ["spring"]),
        ("om efteråret", ["autumn"]),
        ("efterårets kurser", ["autumn"]),
        ("næste forår", ["spring"]),
        ("i det kommende efterår", ["autumn"]),
        ("forårssemesteret", ["spring"]),
        ("efterårssemestret", ["autumn"]),
        ("forårskurser", ["spring"]),
        ("efterårs-kursus", ["autumn"]),
        ("forårs- eller efterårssemester", ["spring", "autumn"]),
        ("i januarperioden", ["jan"]),
        ("junikurser", ["jun"]),
        ("i sommer", ["jun", "jul", "aug"]),
        ("om sommeren", ["jun", "jul", "aug"]),
        ("sommerkurser", ["jun", "jul", "aug"]),
        ("in the summer", ["jun", "jul", "aug"]),
        ("summer courses", ["jun", "jul", "aug"]),
        ("next spring", ["spring"]),
        ("this autumn", ["autumn"]),
    ],
)
def test_the_forms_of_a_season(text: str, periods: list[str]) -> None:
    i = parse_intent(f"robotics {text}")
    assert [c.value for c in i.chips if c.field == "periods"] == periods
    assert i.query == "robotics", text  # no leftover of the season is searched for


@pytest.mark.parametrize(
    "text",
    [
        "3-ugers kursus",
        "3 ugers kurser",
        "3-ugerskursus",
        "treugersperioden",
        "3-week course",
        "three week courses",
        "3-week period",
    ],
)
def test_three_week_courses(text: str) -> None:
    i = parse_intent(f"robotics {text}")
    assert [(c.field, c.value) for c in i.chips] == [("durations", 3)]
    assert i.query == "robotics", text


def test_three_weeks_in_a_month_are_two_filters_and_13_weeks_are_none() -> None:
    assert fields("3-ugers kurser i januar") == {"durations": [3], "periods": ["jan"]}
    assert fields("13-ugers kursus") == fields("13-week course") == {}


@pytest.mark.parametrize(
    "text",
    [
        "Efterårsferie",
        "forårsrengøring",
        "sommerfugle",
        "sommerhus arkitektur",
        "Sommeruniversitet",
        "Summer School in Gravity Field",
        "Generative Modeling Spring School",
        "Matematik 2 (summer university)",
    ],
)
def test_a_title_with_a_season_in_it_is_no_filter(text: str) -> None:
    i = parse_intent(text)
    assert i.chips == [] and i.query is not None


@pytest.mark.parametrize(
    "text",
    ["ikke i foråret", "ikke om efteråret", "undgå sommeren", "not in autumn", "no summer courses"],
)
def test_a_season_that_is_ruled_out_is_not_asked_for(text: str) -> None:
    # No filter leaves a season out, so the words are reported and nothing is set.
    i = parse_intent(f"robotics, {text}")
    assert i.chips == [] and i.query == "robotics" and len(i.unmatched) == 1, text


@pytest.mark.parametrize(
    "text",
    [
        "no 3-week courses",
        "not three-week courses",
        "without 3-week courses",
        "ikke 3-ugers kurser",
        "undgå 3-ugers kurser",
    ],
)
def test_three_week_courses_that_are_ruled_out_are_not_asked_for(text: str) -> None:
    i = parse_intent(f"robotics, {text}")
    assert i.chips == [] and i.query == "robotics" and len(i.unmatched) == 1, text


@pytest.mark.parametrize(
    ("text", "ruled_out"),
    [
        ("not in january or june", "not in january or june"),
        ("undgå januar og juni", "undgå januar og juni"),
        ("no spring, autumn or january courses", "no spring, autumn or january"),
        ("ikke i januar eller i juni", "ikke i januar eller i juni"),
        ("neither january nor june", "neither january nor june"),
        ("without summer or 3-week courses", "without summer or 3-week"),
        ("no courses in january", "no courses in january"),
        # Unclear on purpose: "spring courses please" may be a wish of its own, but a comma also
        # lists what is not wanted. It is read as the list: reported, rather than a filter that may
        # ask for what was ruled out.
        ("not in january, spring courses please", "not in january, spring"),
    ],
)
def test_a_list_of_unwanted_periods_is_ruled_out_as_a_whole(text: str, ruled_out: str) -> None:
    i = parse_intent(text)
    assert i.chips == [] and i.unmatched == [ruled_out], text


@pytest.mark.parametrize(
    ("text", "ruled_out"),
    [
        ("I do not want courses in january", "do not want courses in january"),
        ("I don't want to study in june", "don't want to study in june"),
        ("I don\u2019t want January", "don\u2019t want January"),
        ("I can't take courses in the summer", "can't take courses in the summer"),
        ("nothing in january", "nothing in january"),
        ("jeg vil ikke have kurser i januar", "ikke have kurser i januar"),
    ],
)
def test_a_whole_sentence_with_not_rules_out_too(text: str, ruled_out: str) -> None:
    i = parse_intent(text)
    assert i.chips == [] and i.unmatched == [ruled_out] and i.query is None, text


@pytest.mark.parametrize(
    ("text", "days"),
    [
        ("no courses on fridays", ["fri"]),
        ("I don't want classes on Fridays", ["fri"]),
        ("I cannot on mondays", ["mon"]),
        ("jeg vil ikke have kurser om fredagen", ["fri"]),
        ("ingen kurser på fredage", ["fri"]),
        ("avoid mondays and fridays", ["mon", "fri"]),
        ("not on monday, tuesday or a friday", ["mon", "tue", "fri"]),
        ("ikke om mandagen eller om fredagen", ["mon", "fri"]),
    ],
)
def test_days_that_are_ruled_out_in_a_sentence_or_a_list(text: str, days: list[str]) -> None:
    i = parse_intent(text)
    assert [(c.field, c.value) for c in i.chips] == [("exclude_days", d) for d in days], text
    assert i.unmatched == [] and i.query is None, text


def test_days_and_periods_in_one_list_are_both_ruled_out() -> None:
    for text in ("not on fridays or in january", "not in january or on fridays"):
        i = parse_intent(text)
        assert [(c.field, c.value) for c in i.chips] == [("exclude_days", "fri")], text
        assert i.unmatched == [text] and i.query is None, text


def test_a_comma_after_a_day_starts_the_next_wish() -> None:
    assert fields("robotics, avoid Fridays, autumn, not too heavy") == {
        "exclude_days": ["fri"],
        "periods": ["autumn"],
        "workload_max": [LIGHT_WORKLOAD_MAX],
    }


def test_a_not_about_something_else_leaves_the_period() -> None:
    for text in ("not too heavy courses in january", "I can't wait to take courses in january"):
        assert fields(text)["periods"] == ["jan"], text


def test_what_follows_a_but_is_asked_for() -> None:
    assert fields("not in spring but autumn") == {"periods": ["autumn"]}
    assert fields("not in january and not june") == {}
