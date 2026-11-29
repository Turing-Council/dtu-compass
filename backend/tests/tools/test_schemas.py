"""Schema rules of 02-architecture §5 / AGT-09: flat inputs that pass OpenAI strict mode."""

import json
from typing import Any

import pytest

from dtuca.tools import registry as reg

TOOLS = list(reg.REGISTRY.tools.values())
_NULL = {"type": "null"}
# What strict mode accepts besides structure; anything else would be silently dropped or refused.
_STRICT_KEYWORDS = {
    "type", "properties", "required", "additionalProperties", "items", "anyOf", "enum", "const",
    "description", "$ref", "$defs", "minimum", "maximum", "exclusiveMinimum", "exclusiveMaximum",
    "minItems", "maxItems", "pattern", "format", "multipleOf",
}  # fmt: skip


def resolve(schema: dict[str, Any], node: dict[str, Any]) -> dict[str, Any]:
    if ref := node.get("$ref"):
        return schema["$defs"][ref.rsplit("/", 1)[1]]  # type: ignore[no-any-return]
    return node


def walk(schema: dict[str, Any], node: dict[str, Any], depth: int = 0):  # type: ignore[no-untyped-def]
    """Yield (depth, node) for every schema node, following $ref."""
    node = resolve(schema, node)
    yield depth, node
    for p in node.get("properties", {}).values():
        yield from walk(schema, p, depth + 1)
    if isinstance(node.get("items"), dict):
        yield from walk(schema, node["items"], depth + 1)
    for sub in node.get("anyOf", []):
        yield from walk(schema, sub, depth)


@pytest.mark.parametrize("d", TOOLS, ids=lambda d: d.name)
def test_inputs_are_flat(d: reg.ToolDef) -> None:
    schema = d.input_schema()
    assert schema["type"] == "object" and schema["additionalProperties"] is False
    for depth, node in walk(schema, schema):
        # No unions except "X or null"; no oneOf/allOf; objects nest at most one level (filter).
        assert "oneOf" not in node and "allOf" not in node
        if "anyOf" in node:
            assert len(node["anyOf"]) == 2 and _NULL in node["anyOf"], node
        if node.get("type") == "object":
            assert depth <= 1, "inputs nest at most one object deep (the shared filter)"
            assert node["additionalProperties"] is False
        if node.get("type") == "array":
            assert resolve(schema, node["items"]).get("type") != "object", "no arrays of objects"


@pytest.mark.parametrize("d", TOOLS, ids=lambda d: d.name)
def test_inputs_pass_openai_strict_mode(d: reg.ToolDef) -> None:
    schema = d.strict_input_schema()
    assert schema["type"] == "object"  # strict mode: the root is an object, never anyOf
    assert "$ref" not in json.dumps(schema) and "$defs" not in schema, "refs are inlined"
    for _, node in walk(schema, schema):
        assert set(node) <= _STRICT_KEYWORDS, set(node) - _STRICT_KEYWORDS
        if node.get("type") == "object":
            assert node["additionalProperties"] is False
            assert node["required"] == list(node["properties"]), "every property is required"


def test_strictify_leaves_the_published_schema_alone() -> None:
    d = reg.REGISTRY.tools["search_courses"]
    before = d.input_schema()
    d.strict_input_schema()
    assert d.input_schema() == before
    assert "default" in before["properties"]["limit"]
    assert "default" not in d.strict_input_schema()["properties"]["limit"]


def test_strict_variant_makes_optional_fields_nullable_not_missing() -> None:
    s = reg.REGISTRY.tools["search_courses"].strict_input_schema()
    assert "query" in s["required"] and {"type": "null"} in s["properties"]["query"]["anyOf"]


@pytest.mark.parametrize("d", TOOLS, ids=lambda d: d.name)
def test_every_property_is_documented_for_llms(d: reg.ToolDef) -> None:
    schema = d.input_schema()
    for depth, node in walk(schema, schema):
        if depth == 0:
            for name, p in node.get("properties", {}).items():
                if name != "filter":  # described on the field, its members below
                    assert resolve(schema, p).get("description") or p.get("description"), name
    assert d.description and "\n" in d.description


@pytest.mark.parametrize("d", TOOLS, ids=lambda d: d.name)
def test_annotations_say_read_only(d: reg.ToolDef) -> None:
    assert d.annotations["readOnlyHint"] is True and d.annotations["openWorldHint"] is False
