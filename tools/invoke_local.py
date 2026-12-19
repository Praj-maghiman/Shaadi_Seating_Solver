"""Local CLI invocation wrapper wired to the real Quiet-Repair pipeline."""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parent.parent
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from engine.model import build_guest_to_table_map
from engine.pipeline import execute_repair_pipeline
from engine.presets import PRESET_IDS, get_preset
from tools.check_contract import infer_definition_name, validate_document


def _cohesion_pct(state: dict[str, Any] | None) -> float:
    if not state:
        return 0.0
    g2t = build_guest_to_table_map(state)
    households = [hh for hh in state.get("households", []) if hh.get("units")]
    if not households:
        return 100.0
    intact = 0
    for hh in households:
        tids = {
            g2t.get(gid)
            for u in hh.get("units", [])
            for gid in u.get("guest_ids", [])
        }
        if len(tids) == 1 and None not in tids:
            intact += 1
    return round(100.0 * intact / len(households), 2)


def _raw_moved_guests(v1_state: dict[str, Any], v2_state: dict[str, Any] | None) -> int:
    if not v2_state:
        return 0
    v1_map = build_guest_to_table_map(v1_state)
    v2_map = build_guest_to_table_map(v2_state)
    return sum(
        1 for gid, t1 in v1_map.items()
        if t1 is not None and gid in v2_map and v2_map[gid] != t1
    )


def _build_summary(
    v1_state: dict[str, Any],
    disruption_request: dict[str, Any],
    response: dict[str, Any],
    contract_errors: list[str],
) -> dict[str, Any]:
    qr = response["quiet_repair"]
    qr_val = qr["validation"]
    qr_soft = qr_val["soft_metrics"]

    base = response.get("full_resolve_baseline")
    base_summary: dict[str, Any] | None = None
    if base is not None:
        b_val = base["validation"]
        b_soft = b_val["soft_metrics"]
        raw_moved = _raw_moved_guests(v1_state, base.get("state"))
        aligned_moved = b_soft["moved_guests"]
        ratio = (
            round(aligned_moved / max(1, qr_soft["moved_guests"]), 2)
            if response["status"] == "SOLVED" and b_val["is_valid"]
            else None
        )
        base_summary = {
            "is_valid": b_val["is_valid"],
            "raw_moved_guests": raw_moved,
            "aligned_moved_guests": aligned_moved,
            "family_cohesion_pct": _cohesion_pct(base.get("state")),
            "elder_heated_pct": round(b_soft["elder_warm_satisfaction"] * 100.0, 2),
            "move_reduction_ratio": ratio,
        }

    summary: dict[str, Any] = {
        "event_id": response["event_id"],
        "version": response["version"],
        "scenario_label": disruption_request.get("scenario_label", ""),
        "status": response["status"],
        "contract_valid": len(contract_errors) == 0,
        "quiet_repair_metrics": {
            "is_valid": qr_val["is_valid"],
            "moved_guests": qr_soft["moved_guests"],
            "moved_units": qr_soft["moved_units"],
            "disrupted_households": qr_soft["disrupted_households"],
            "flex_seats_used": qr_soft["flex_seats_used"],
            "family_cohesion_pct": _cohesion_pct(qr.get("state")),
            "elder_heated_pct": round(qr_soft["elder_warm_satisfaction"] * 100.0, 2),
            "audit_cards_count": len(qr["audit_trail"]),
            "usher_rows_count": len(qr["usher_change_sheet"]),
            "summary": qr_val["summary"],
        },
        "baseline_metrics": base_summary,
        "aws_meta": response["aws_meta"],
    }
    if qr.get("blocker_diagnostics") is not None:
        summary["blocker_diagnostics"] = qr["blocker_diagnostics"]
    return summary


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Run the Quiet-Repair pipeline on a DisruptionRequest fixture or built-in preset."
    )
    parser.add_argument(
        "fixture_path",
        nargs="?",
        type=Path,
        help="Path to a DisruptionRequest JSON fixture (e.g. contract/fixtures/change_late_rsvp.json).",
    )
    parser.add_argument(
        "--venue",
        type=Path,
        default=None,
        help="Optional VenueState JSON path (defaults to contract/fixtures/venue_v1.json when using fixture_path).",
    )
    parser.add_argument(
        "--preset",
        choices=PRESET_IDS,
        default=None,
        help="Run one of the built-in venue presets instead of a fixture file.",
    )
    parser.add_argument(
        "--seed",
        type=int,
        default=42,
        help="Deterministic seed when using --preset (default: 42).",
    )
    parser.add_argument(
        "--full",
        action="store_true",
        help="Print full RepairResponse JSON instead of the compact summary + metrics.",
    )
    args = parser.parse_args(argv)

    if args.preset is not None:
        v1_state, disruption_request = get_preset(args.preset, seed=args.seed)
    elif args.fixture_path is not None:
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

        if def_name != "DisruptionRequest" and "disruptions" not in payload:
            print(
                json.dumps(
                    {
                        "status": "VALIDATED_INPUT",
                        "schema": def_name or "RootOneOf",
                        "fixture": str(args.fixture_path),
                        "execution_mode": "LOCAL_SOLVER",
                        "note": "Pass a DisruptionRequest fixture or --preset to run execute_repair_pipeline.",
                    },
                    indent=2,
                )
            )
            return 0

        disruption_request = payload
        venue_path = args.venue or (REPO_ROOT / "contract" / "fixtures" / "venue_v1.json")
        if not venue_path.is_absolute():
            venue_path = (REPO_ROOT / venue_path).resolve()
        if not venue_path.exists():
            print(f"[FAIL] Venue file not found: {venue_path}", file=sys.stderr)
            return 1
        v1_state = json.loads(venue_path.read_text(encoding="utf-8"))
        v_errors = validate_document(v1_state, def_name="VenueState")
        if v_errors:
            print(f"[FAIL] Venue contract validation failed for {venue_path}: {v_errors}", file=sys.stderr)
            return 1
    else:
        parser.error("Provide either a fixture_path or --preset.")
        return 2

    response = execute_repair_pipeline(v1_state, disruption_request)
    resp_errors = validate_document(response, def_name="RepairResponse")
    if resp_errors:
        print(f"[FAIL] RepairResponse failed schema validation: {resp_errors}", file=sys.stderr)
        return 1

    if args.full:
        print(json.dumps(response, indent=2))
    else:
        summary = _build_summary(v1_state, disruption_request, response, resp_errors)
        print(json.dumps(summary, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
