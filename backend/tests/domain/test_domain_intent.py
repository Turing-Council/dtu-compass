"""Free text to filters by keyword rules (SRCH-01/02)."""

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
