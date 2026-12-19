"""Local CLI invocation wrapper (Slice 0 stub, wired to lambda/handler.py in Slice A2)."""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from tools.check_contract import infer_definition_name, validate_document


def build_stub_response(request_data: dict) -> dict:
    event_id = request_data.get("event_id", "EVT_UNKNOWN")
    base_version = request_data.get("base_version", 1)
    scenario_label = request_data.get("scenario_label", "Slice 0 Stub Scenario")
    return {
        "event_id": event_id,
        "version": base_version + 1,
        "status": "UNSOLVABLE",
        "quiet_repair": {
            "state": None,
            "validation": {
                "is_valid": False,
                "hard_violations": [
                    {
                        "code": "H1",
                        "message": f"Slice 0 stub response for '{scenario_label}' (solver wired in Slice 1/A2).",
                        "entity_ids": [event_id],
                    }
                ],
                "soft_metrics": {
                    "moved_guests": 0,
                    "moved_units": 0,
                    "disrupted_households": 0,
                    "flex_seats_used": 0,
                    "elder_warm_satisfaction": 0.0,
                },
                "summary": "Stub execution only: real quiet-repair solver not yet wired.",
            },
            "audit_trail": [],
            "usher_change_sheet": [],
            "blocker_diagnostics": {
                "reason_summary": "Slice 0 stub mode active; wire lambda/handler.py in Slice A2.",
                "blocking_constraints": [
                    {
                        "code": "H1",
                        "description": "Stub placeholder response.",
                        "deficit_seats": 0,
                        "deficit_wheelchair_slots": 0,
                        "affected_table_ids": [],
                    }
                ],
                "override_previews": [
                    {
                        "override_key": "allow_main_hall_elder",
                        "label": "Stub Override Preview",
                        "description": "Placeholder preview until Slice 1 engine is implemented.",
                        "predicted_status": "UNSOLVABLE",
                        "estimated_moved_guests": 0,
                        "tradeoff_summary": "No solver executed in Slice 0 stub.",
                    }
                ],
            },
        },
        "full_resolve_baseline": None,
        "aws_meta": {
            "request_id": "req-slice0-local-stub",
            "duration_ms": 1,
            "dynamodb_version": base_version,
            "execution_mode": "LOCAL_STUB",
        },
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Validate a contract fixture and return a Slice 0 stub response."
    )
    parser.add_argument(
        "fixture_path",
        type=Path,
        help="Path to a JSON input fixture (e.g. contract/fixtures/change_late_rsvp.json).",
    )
    args = parser.parse_args(argv)

    target = args.fixture_path
    if not target.is_absolute():
        target = (REPO_ROOT / target).resolve()

    if not target.exists():
        print(f"[FAIL] Input file not found: {target}", file=sys.stderr)
        return 1

    try:
        payload = json.loads(target.read_text(encoding="utf-8"))
    except json.JSONDecodeError as exc:
        print(f"[FAIL] Invalid JSON in {target}: {exc}", file=sys.stderr)
        return 1

    def_name = infer_definition_name(target)
    errors = validate_document(payload, def_name=def_name)
    if errors:
        print(f"[FAIL] Contract validation failed for {target}:", file=sys.stderr)
        for err in errors:
            print(f"  - {err}", file=sys.stderr)
        return 1

    if def_name == "DisruptionRequest" or (def_name is None and "disruptions" in payload):
        stub = build_stub_response(payload)
        stub_errors = validate_document(stub, def_name="RepairResponse")
        if stub_errors:
            print(f"[FAIL] Internal stub response violated RepairResponse schema: {stub_errors}", file=sys.stderr)
            return 1
        print(json.dumps(stub, indent=2))
    else:
        print(
            json.dumps(
                {
                    "status": "VALIDATED_INPUT",
                    "schema": def_name or "RootOneOf",
                    "fixture": str(args.fixture_path),
                    "execution_mode": "LOCAL_STUB",
                    "note": "Pass a DisruptionRequest fixture to emit a stub RepairResponse.",
                },
                indent=2,
            )
        )
    return 0


if __name__ == "__main__":
    sys.exit(main())
