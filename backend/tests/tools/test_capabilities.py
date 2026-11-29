from dtuca.tools.capabilities import CAPABILITIES, PLANNED
from dtuca.tools.registry import REGISTRY


def test_every_capability_names_a_tool_that_exists_or_is_planned() -> None:
    named = {t for tools in CAPABILITIES.values() for t in tools}
    assert named <= set(REGISTRY.tools) | PLANNED, named - set(REGISTRY.tools) - PLANNED


def test_planned_lists_only_tools_that_are_not_built_yet() -> None:
    assert not PLANNED & set(REGISTRY.tools)


def test_every_registered_tool_backs_a_capability() -> None:
    named = {t for tools in CAPABILITIES.values() for t in tools}
    assert set(REGISTRY.tools) <= named
