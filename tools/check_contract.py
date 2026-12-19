"""Stdlib-only JSON Schema contract validator for Shaadi Seating Solver."""

from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parent.parent
SCHEMA_PATH = REPO_ROOT / "contract" / "schema.json"
FIXTURES_DIR = REPO_ROOT / "contract" / "fixtures"

PREFIX_TO_DEF = {
    "venue_": "VenueState",
    "change_": "DisruptionRequest",
    "result_": "RepairResponse",
}


def _type_matches(value: Any, expected_type: str) -> bool:
    if expected_type == "null":
        return value is None
    if expected_type == "boolean":
        return isinstance(value, bool)
    if expected_type == "integer":
        return isinstance(value, int) and not isinstance(value, bool)
    if expected_type == "number":
        return (isinstance(value, (int, float)) and not isinstance(value, bool))
    if expected_type == "string":
        return isinstance(value, str)
    if expected_type == "array":
        return isinstance(value, list)
    if expected_type == "object":
        return isinstance(value, dict)
    return False


def _resolve_ref(ref: str, root_schema: dict[str, Any]) -> dict[str, Any]:
    if not ref.startswith("#/"):
        raise ValueError(f"Unsupported $ref format: {ref}")
    node: Any = root_schema
    for part in ref[2:].split("/"):
        if not isinstance(node, dict) or part not in node:
            raise ValueError(f"Unresolvable $ref: {ref}")
        node = node[part]
    return node


def validate_node(
    value: Any,
    schema: dict[str, Any],
    root_schema: dict[str, Any],
    path: str = "$",
) -> list[str]:
    """Validate a JSON value against a schema node, returning field-path errors."""
    if "$ref" in schema:
        target = _resolve_ref(schema["$ref"], root_schema)
        return validate_node(value, target, root_schema, path)

    errors: list[str] = []

    if "oneOf" in schema:
        branches = schema["oneOf"]
        branch_errors: list[list[str]] = []
        matches = 0
        for branch in branches:
            errs = validate_node(value, branch, root_schema, path)
            if not errs:
                matches += 1
            branch_errors.append(errs)
        if matches == 1:
            return []
        if matches > 1:
            return [f"{path}: matched {matches} branches of oneOf (expected exactly 1)"]
        # Report the closest matching branch (fewest errors) for clear diagnostics.
        best_errs = min(branch_errors, key=len)
        return best_errs

    if "type" in schema:
        allowed_types = schema["type"] if isinstance(schema["type"], list) else [schema["type"]]
        if not any(_type_matches(value, t) for t in allowed_types):
            actual = type(value).__name__
            return [f"{path}: expected type {allowed_types}, got {actual}"]

    if "enum" in schema:
        if value not in schema["enum"]:
            return [f"{path}: value {value!r} not in enum {schema['enum']}"]

    if isinstance(value, str):
        if "minLength" in schema and len(value) < schema["minLength"]:
            errors.append(f"{path}: string length {len(value)} < minLength {schema['minLength']}")

    if isinstance(value, (int, float)) and not isinstance(value, bool):
        if "minimum" in schema and value < schema["minimum"]:
            errors.append(f"{path}: value {value} < minimum {schema['minimum']}")
        if "maximum" in schema and value > schema["maximum"]:
            errors.append(f"{path}: value {value} > maximum {schema['maximum']}")

    if isinstance(value, list):
        if "minItems" in schema and len(value) < schema["minItems"]:
            errors.append(f"{path}: array length {len(value)} < minItems {schema['minItems']}")
        if "items" in schema:
            item_schema = schema["items"]
            for idx, item in enumerate(value):
                errors.extend(validate_node(item, item_schema, root_schema, f"{path}[{idx}]"))

    if isinstance(value, dict):
        required = schema.get("required", [])
        for req_key in required:
            if req_key not in value:
                errors.append(f"{path}.{req_key}: missing required key")

        props = schema.get("properties", {})
        addl = schema.get("additionalProperties", True)

        for key, prop_val in value.items():
            key_path = f"{path}.{key}"
            if key in props:
                errors.extend(validate_node(prop_val, props[key], root_schema, key_path))
            elif addl is False:
                errors.append(f"{key_path}: unexpected property (additionalProperties=false)")
            elif isinstance(addl, dict):
                errors.extend(validate_node(prop_val, addl, root_schema, key_path))

    return errors


def load_schema(schema_path: Path = SCHEMA_PATH) -> dict[str, Any]:
    with schema_path.open("r", encoding="utf-8") as fh:
        return json.load(fh)


def infer_definition_name(fixture_path: Path) -> str | None:
    name = fixture_path.name
    for prefix, def_name in PREFIX_TO_DEF.items():
        if name.startswith(prefix):
            return def_name
    return None


def validate_document(
    data: Any,
    def_name: str | None = None,
    schema_path: Path = SCHEMA_PATH,
) -> list[str]:
    root_schema = load_schema(schema_path)
    target_schema: dict[str, Any]
    if def_name is not None:
        target_schema = {"$ref": f"#/$defs/{def_name}"}
    else:
        target_schema = root_schema
    return validate_node(data, target_schema, root_schema, "$")


def check_all_fixtures(fixtures_dir: Path = FIXTURES_DIR, schema_path: Path = SCHEMA_PATH) -> int:
    if not schema_path.exists():
        print(f"[FAIL] Schema not found: {schema_path}")
        return 1

    fixture_files = sorted(fixtures_dir.glob("*.json"))
    if not fixture_files:
        print(f"[FAIL] No fixture JSON files found in {fixtures_dir}")
        return 1

    all_ok = True
    for fixture_path in fixture_files:
        rel_path = fixture_path.relative_to(REPO_ROOT)
        try:
            with fixture_path.open("r", encoding="utf-8") as fh:
                data = json.load(fh)
        except json.JSONDecodeError as exc:
            print(f"[FAIL] {rel_path}: invalid JSON ({exc})")
            all_ok = False
            continue

        def_name = infer_definition_name(fixture_path)
        errors = validate_document(data, def_name=def_name, schema_path=schema_path)
        label = def_name or "RootOneOf"
        if errors:
            all_ok = False
            print(f"[FAIL] {rel_path} ({label}): {len(errors)} error(s)")
            for err in errors[:15]:
                print(f"       - {err}")
            if len(errors) > 15:
                print(f"       ... and {len(errors) - 15} more error(s)")
        else:
            print(f"[PASS] {rel_path} ({label})")

    return 0 if all_ok else 1


def main() -> int:
    return check_all_fixtures()


if __name__ == "__main__":
    sys.exit(main())
