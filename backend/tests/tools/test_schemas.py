"""Schema rules of 02-architecture §5 / AGT-09: flat inputs that pass OpenAI strict mode."""

import json
from collections.abc import Iterator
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


def _is_object(schema: dict[str, Any], node: dict[str, Any]) -> bool:
    return resolve(schema, node).get("type") == "object"


def _is_scalar_or_scalars(schema: dict[str, Any], node: dict[str, Any]) -> bool:
    node = resolve(schema, node)
    if "anyOf" in node:
        return all(_is_scalar_or_scalars(schema, sub) for sub in node["anyOf"])
    if node.get("type") == "array":
        return resolve(schema, node["items"]).get("type") not in ("object", "array")
    return node.get("type") != "object"


@pytest.mark.parametrize("d", TOOLS, ids=lambda d: d.name)
def test_inputs_are_flat(d: reg.ToolDef) -> None:
    schema = d.input_schema()
    assert schema["type"] == "object" and schema["additionalProperties"] is False
    for _, node in walk(schema, schema):
        # No unions except "X or null"; no oneOf/allOf.
        assert "oneOf" not in node and "allOf" not in node
        if "anyOf" in node:
            assert len(node["anyOf"]) == 2 and _NULL in node["anyOf"], node
        if node.get("type") == "object":
            assert node["additionalProperties"] is False
    # Shape: the root holds scalars, scalar lists, one object level (the shared filter, a plan)
    # and lists of flat objects (plan items, groups, ops); a flat object holds scalars and
    # scalar lists only; a one-level object may also hold lists of flat objects, and a plan its one
    # flat `thesis` object or null (PLAN-13).
    for prop in schema["properties"].values():
        for sub in prop.get("anyOf", [prop]):
            sub = resolve(schema, sub)
            if sub.get("type") == "object":
                for name, inner in sub["properties"].items():
                    inner = resolve(schema, inner)
                    if name == "thesis":
                        thesis = next(x for x in inner["anyOf"] if x != _NULL)
                        flat = resolve(schema, thesis)["properties"].values()
                        assert all(_is_scalar_or_scalars(schema, p) for p in flat)
                        continue
                    if inner.get("type") == "array" and _is_object(schema, inner["items"]):
                        flat = resolve(schema, inner["items"])["properties"].values()
                        assert all(_is_scalar_or_scalars(schema, p) for p in flat)
                    else:
                        assert _is_scalar_or_scalars(schema, inner)
            elif sub.get("type") == "array" and _is_object(schema, sub["items"]):
                flat = resolve(schema, sub["items"])["properties"]
                # The one exception: edit_plan's `replace_items` op carries `items[]` (§5.1), a
                # list of flat objects inside an op.
                nested = {"items"} if d.name == "edit_plan" else set()
                assert all(
                    _is_scalar_or_scalars(schema, p) for k, p in flat.items() if k not in nested
                )
                for k in nested & set(flat):
                    inner = resolve(schema, next(x for x in flat[k]["anyOf"] if x != _NULL))
                    inner_props = resolve(schema, inner["items"])["properties"].values()
                    assert all(_is_scalar_or_scalars(schema, p) for p in inner_props)


def closed_objects(node: Any, path: str = "$") -> Iterator[str]:
    """Where a schema says ``additionalProperties: false``: any depth, ``$defs`` included."""
    if isinstance(node, dict):
        if node.get("additionalProperties") is False:
            yield path
        for k, v in node.items():
            yield from closed_objects(v, f"{path}.{k}")
    elif isinstance(node, list):
        for i, v in enumerate(node):
            yield from closed_objects(v, f"{path}[{i}]")


@pytest.mark.parametrize("d", TOOLS, ids=lambda d: d.name)
def test_published_outputs_are_open_for_new_fields(d: reg.ToolDef) -> None:
    """A connected MCP client checks answers against the schema it read when it connected."""
    assert list(closed_objects(d.output_schema())) == []


def test_open_outputs_keep_the_value_type_of_a_map() -> None:
    props = reg.REGISTRY.tools["validate_plan"].output_schema()["properties"]
    assert props["issue_counts"]["additionalProperties"] == {"type": "integer"}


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
    # Write tools, and whether they may overwrite or delete what exists (destructiveHint).
    writes = {
        "report_data_issue": False,  # additive only
        "update_me": False,
        "create_plan": False,
        "edit_plan": True,
        "restore_plan_version": True,
        "set_sharing": False,  # cannot widen exposure by itself (AGT-08)
        "delete_plan": True,
        "decide_approval": True,  # applies or deletes what an agent asked for
        "update_display_name": False,
        "create_personal_token": False,  # web only
        "revoke_personal_token": True,  # web only
    }
    assert d.annotations["readOnlyHint"] is (d.name not in writes)
    assert d.annotations["openWorldHint"] is False
    if d.name in writes:
        assert d.annotations["destructiveHint"] is writes[d.name]
