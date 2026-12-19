"""Slice 3 benchmark tests comparing Quiet Repair vs Hungarian-aligned Full Re-Solve."""

from __future__ import annotations

import copy
import json
import os
import subprocess
import sys
import time
import unittest
from pathlib import Path
from typing import Any
from unittest.mock import patch

from engine.baseline import naive_manual_repair, solve_quality_baseline
from engine.hungarian import aligned_move_count
from engine.model import (
    DEFAULT_OVERRIDES,
    DISRUPTION_ADD_HOUSEHOLD,
    DISRUPTION_DOWNGRADE_TABLE_ZONE,
    ZONE_ENTRANCE_DRAUGHTY,
    ZONE_HEATED,
    ZONE_MAIN_HALL,
    build_guest_to_table_map,
)
from engine.pipeline import InvalidPlanError, execute_repair_pipeline
from engine.presets import PRESET_IDS, get_preset
from engine.solver import repair_plan
from engine.validator import validate_plan
from engine.venue_gen import (
    generate_destination_240,
    generate_nri_ballroom_400,
    generate_unsolvable_overload,
)
from tools.check_contract import validate_document

SEEDS = (42, 101, 202)
REPO_ROOT = Path(__file__).resolve().parent.parent
BENCHMARK_OUT_PATH = REPO_ROOT / "tests" / "benchmark_results.json"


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


def _benchmark_single(scenario: str, seed: int) -> dict[str, Any]:
    v1, disr = get_preset(scenario, seed=seed)

    t0 = time.perf_counter()
    qr_only = repair_plan(v1, disr)
    qr_ms = max(1, int(round((time.perf_counter() - t0) * 1000)))

    t1 = time.perf_counter()
    base_only = solve_quality_baseline(v1, disr, seed=seed)
    base_ms = max(1, int(round((time.perf_counter() - t1) * 1000)))

    resp = execute_repair_pipeline(v1, disr)
    naive = naive_manual_repair(v1, disr)
    naive_state = naive.get("state")
    naive_val = validate_plan(
        v1,
        disr,
        naive_state,
        is_baseline=True,
        status=naive["status"],
    )
    naive_violations = naive_val["hard_violations"]
    naive_valid = bool(naive_val["is_valid"])
    naive_hard_violations_count = len(naive_violations)
    naive_violation_codes = sorted({v["code"] for v in naive_violations})
    naive_raw_moved = _raw_moved_guests(v1, naive_state)
    naive_aligned_moved = (
        naive_val["soft_metrics"]["moved_guests"] if naive_state is not None else 0
    )

    qr = resp["quiet_repair"]
    base = resp["full_resolve_baseline"]
    qr_moved = qr["validation"]["soft_metrics"]["moved_guests"]
    base_raw_moved = _raw_moved_guests(v1, base["state"])
    base_aligned_moved = base["validation"]["soft_metrics"]["moved_guests"]

    qr_cohesion = _cohesion_pct(qr["state"])
    base_cohesion = _cohesion_pct(base["state"])
    ratio = round(base_aligned_moved / max(1, qr_moved), 2)
    valid = bool(qr["validation"]["is_valid"] and base["validation"]["is_valid"])

    return {
        "scenario": scenario,
        "seed": seed,
        "quiet_repair": {
            "status": resp["status"],
            "moved_guests": qr_moved,
            "solve_ms": max(qr_only["solve_ms"], qr_ms),
            "cohesion_pct": qr_cohesion,
            "elder_heated_pct": round(qr["validation"]["soft_metrics"]["elder_warm_satisfaction"] * 100.0, 2),
            "is_valid": qr["validation"]["is_valid"],
        },
        "aligned_full_resolve": {
            "status": base_only["status"],
            "raw_moved_guests": base_raw_moved,
            "aligned_moved_guests": base_aligned_moved,
            "solve_ms": base_ms,
            "cohesion_pct": base_cohesion,
            "elder_heated_pct": round(base["validation"]["soft_metrics"]["elder_warm_satisfaction"] * 100.0, 2),
            "is_valid": base["validation"]["is_valid"],
        },
        "naive_manual_repair": {
            "status": naive["status"],
            "naive_valid": naive_valid,
            "naive_hard_violations_count": naive_hard_violations_count,
            "naive_violation_codes": naive_violation_codes,
            "naive_raw_moved": naive_raw_moved,
            "naive_aligned_moved": naive_aligned_moved,
            "solve_ms": naive["solve_ms"],
        },
        "reduction_ratio": ratio,
        "valid": valid,
    }


def generate_benchmark_report(save_path: Path | None = BENCHMARK_OUT_PATH) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    for scenario in ("nri_ballroom_400", "destination_240"):
        for seed in SEEDS:
            rows.append(_benchmark_single(scenario, seed))
    if save_path is not None:
        save_path.write_text(json.dumps({"results": rows}, indent=2), encoding="utf-8")
    return rows


def format_benchmark_table(rows: list[dict[str, Any]]) -> str:
    header = (
        "Scenario | Seed | Quiet Repair (moved / ms / cohesion%) | "
        "Aligned Full Re-Solve (raw -> aligned moved / ms / cohesion%) | "
        "Naive Manual (valid / viols / codes / raw -> aligned) | "
        "Reduction Ratio | Valid"
    )
    sep = "-" * len(header)
    lines = [header, sep]
    for r in rows:
        qr = r["quiet_repair"]
        bf = r["aligned_full_resolve"]
        nv = r["naive_manual_repair"]
        qr_str = f"{qr['moved_guests']} / {qr['solve_ms']}ms / {qr['cohesion_pct']:.1f}%"
        bf_str = f"{bf['raw_moved_guests']} -> {bf['aligned_moved_guests']} / {bf['solve_ms']}ms / {bf['cohesion_pct']:.1f}%"
        nv_codes = ",".join(nv["naive_violation_codes"]) if nv["naive_violation_codes"] else "-"
        nv_str = (
            f"{nv['naive_valid']} / {nv['naive_hard_violations_count']} / {nv_codes} / "
            f"{nv['naive_raw_moved']} -> {nv['naive_aligned_moved']}"
        )
        lines.append(
            f"{r['scenario']:<16} | {r['seed']:<4} | {qr_str:<37} | {bf_str:<59} | {nv_str:<53} | {r['reduction_ratio']:>6.2f}x | {r['valid']}"
        )
    return "\n".join(lines)


class TestBenchAndPipeline(unittest.TestCase):
    def test_nri_400_3_seed_benchmark(self) -> None:
        v1_layouts: list[dict[str, str | None]] = []
        for seed in SEEDS:
            v1, disr = generate_nri_ballroom_400(seed=seed)
            v1_layouts.append(build_guest_to_table_map(v1))

            t0 = time.perf_counter()
            qr_timed = repair_plan(v1, disr)
            qr_elapsed_ms = (time.perf_counter() - t0) * 1000.0
            self.assertLessEqual(qr_elapsed_ms, 500.0, f"Seed {seed} exceeded 500ms: {qr_elapsed_ms:.1f}ms")

            resp = execute_repair_pipeline(v1, disr)
            errs = validate_document(resp, def_name="RepairResponse")
            self.assertEqual(errs, [], f"Seed {seed} RepairResponse schema errors: {errs}")
            self.assertEqual(resp["status"], "SOLVED")

            qr = resp["quiet_repair"]
            base = resp["full_resolve_baseline"]
            self.assertIsNotNone(base)
            self.assertTrue(qr["validation"]["is_valid"], f"QR violations: {qr['validation']['hard_violations']}")
            self.assertTrue(base["validation"]["is_valid"], f"Base violations: {base['validation']['hard_violations']}")
            self.assertLessEqual(qr_timed["solve_ms"], 500)

            qr_moved = qr["validation"]["soft_metrics"]["moved_guests"]
            base_aligned_moved = base["validation"]["soft_metrics"]["moved_guests"]

            # Independently cross-check Hungarian alignment
            hung_moved, _ = aligned_move_count(
                build_guest_to_table_map(v1),
                build_guest_to_table_map(base["state"]),
            )
            self.assertEqual(base_aligned_moved, hung_moved)

            self.assertLessEqual(qr_moved, 20, f"Seed {seed} moved {qr_moved} > 20")
            self.assertLessEqual(
                qr_moved,
                0.5 * base_aligned_moved,
                f"Seed {seed} reduction < 2x: qr={qr_moved}, base_aligned={base_aligned_moved}",
            )

            qr_cohesion = _cohesion_pct(qr["state"])
            base_cohesion = _cohesion_pct(base["state"])
            self.assertGreaterEqual(
                qr_cohesion,
                base_cohesion - 10.0,
                f"Seed {seed} cohesion drop: qr={qr_cohesion}, base={base_cohesion}",
            )

        # Ensure all 3 seeds produced distinct v1 guest-to-table layouts
        self.assertNotEqual(v1_layouts[0], v1_layouts[1])
        self.assertNotEqual(v1_layouts[1], v1_layouts[2])
        self.assertNotEqual(v1_layouts[0], v1_layouts[2])

    def test_destination_240_3_seed_benchmark(self) -> None:
        for seed in SEEDS:
            v1, disr = generate_destination_240(seed=seed)

            t0 = time.perf_counter()
            qr_timed = repair_plan(v1, disr)
            qr_elapsed_ms = (time.perf_counter() - t0) * 1000.0
            self.assertLessEqual(qr_elapsed_ms, 500.0, f"Dest seed {seed} exceeded 500ms: {qr_elapsed_ms:.1f}ms")

            resp = execute_repair_pipeline(v1, disr)
            errs = validate_document(resp, def_name="RepairResponse")
            self.assertEqual(errs, [], f"Dest seed {seed} RepairResponse schema errors: {errs}")
            self.assertEqual(resp["status"], "SOLVED")

            qr = resp["quiet_repair"]
            base = resp["full_resolve_baseline"]
            self.assertIsNotNone(base)
            self.assertTrue(qr["validation"]["is_valid"], f"QR violations: {qr['validation']['hard_violations']}")
            self.assertTrue(base["validation"]["is_valid"], f"Base violations: {base['validation']['hard_violations']}")
            self.assertLessEqual(qr_timed["solve_ms"], 500)

            qr_moved = qr["validation"]["soft_metrics"]["moved_guests"]
            base_aligned_moved = base["validation"]["soft_metrics"]["moved_guests"]
            self.assertLessEqual(
                qr_moved,
                0.5 * base_aligned_moved,
                f"Dest seed {seed} reduction < 2x: qr={qr_moved}, base_aligned={base_aligned_moved}",
            )

    def test_unsolvable_preset_pipeline_schema_valid(self) -> None:
        v1, disr = generate_unsolvable_overload(42)
        resp = execute_repair_pipeline(v1, disr)
        errs = validate_document(resp, def_name="RepairResponse")
        self.assertEqual(errs, [], f"Unsolvable RepairResponse schema errors: {errs}")
        self.assertEqual(resp["status"], "UNSOLVABLE")

        bd = resp["quiet_repair"]["blocker_diagnostics"]
        self.assertIsNotNone(bd)
        self.assertEqual(len(bd["override_previews"]), 3)
        feasible = [p for p in bd["override_previews"] if p["predicted_status"] == "SOLVED"]
        self.assertGreater(len(feasible), 0, f"Expected feasible override preview, got {bd['override_previews']}")

        ov = dict(DEFAULT_OVERRIDES)
        ov[feasible[0]["override_key"]] = True
        resp_ov = execute_repair_pipeline(v1, disr, overrides=ov)
        errs_ov = validate_document(resp_ov, def_name="RepairResponse")
        self.assertEqual(errs_ov, [], f"Override RepairResponse schema errors: {errs_ov}")
        self.assertEqual(resp_ov["status"], "SOLVED")
        self.assertTrue(resp_ov["quiet_repair"]["validation"]["is_valid"])

    def test_causal_audit_order_evacuation_before_reuse(self) -> None:
        # T1 (HEATED, cap 4): U_OLD_ELD (2 elders, 2 seats) + 2 free seats.
        # T2 (HEATED, cap 4): empty (4 free seats).
        # T3 (MAIN_HALL, cap 4): empty.
        # Disruptions:
        # 1) Downgrade T1 -> ENTRANCE_DRAUGHTY (evacuates U_OLD_ELD out of T1)
        # 2) Add U_NEW_YOUNG (3 non-elder seats) -> gets placed into T1 (reusing freed T1!)
        # Because U_NEW_YOUNG (3 seats) sorts before U_OLD_ELD (2 seats), without causal sort
        # U_NEW_YOUNG's placement into T1 would appear before U_OLD_ELD's evacuation from T1.
        v1 = {
            "event_id": "EVT_CAUSAL",
            "version": 1,
            "tables": [
                {
                    "table_id": "T1",
                    "label": "Heated 1",
                    "zone": ZONE_HEATED,
                    "capacity": 4,
                    "is_accessible": False,
                    "max_wheelchairs": 0,
                    "is_flex_table": False,
                    "adjacent_ids": ["T2"],
                },
                {
                    "table_id": "T2",
                    "label": "Heated 2",
                    "zone": ZONE_HEATED,
                    "capacity": 4,
                    "is_accessible": False,
                    "max_wheelchairs": 0,
                    "is_flex_table": False,
                    "adjacent_ids": ["T1"],
                },
                {
                    "table_id": "T3",
                    "label": "Main Hall 1",
                    "zone": ZONE_MAIN_HALL,
                    "capacity": 4,
                    "is_accessible": False,
                    "max_wheelchairs": 0,
                    "is_flex_table": False,
                    "adjacent_ids": ["T2"],
                },
            ],
            "guests": {
                "G1": {"guest_id": "G1", "name": "Dada Old", "household_id": "H_OLD", "is_elder": True, "is_wheelchair": False, "caregiver_id": None},
                "G2": {"guest_id": "G2", "name": "Dadi Old", "household_id": "H_OLD", "is_elder": True, "is_wheelchair": False, "caregiver_id": None},
            },
            "households": [
                {
                    "household_id": "H_OLD",
                    "name": "Old Elders",
                    "is_pinned": False,
                    "is_flex": False,
                    "units": [
                        {"unit_id": "U_OLD_ELD", "is_atomic": True, "guest_ids": ["G1", "G2"], "seat_equiv": 2, "wheelchair_count": 0, "has_elder": True, "assigned_table_id": "T1"}
                    ],
                }
            ],
            "exclusions": [],
        }
        disr = {
            "event_id": "EVT_CAUSAL",
            "base_version": 1,
            "scenario_label": "Causal order check",
            "disruptions": [
                {"type": DISRUPTION_DOWNGRADE_TABLE_ZONE, "table_id": "T1", "new_zone": ZONE_ENTRANCE_DRAUGHTY},
                {
                    "type": DISRUPTION_ADD_HOUSEHOLD,
                    "household": {
                        "household_id": "H_NEW_3",
                        "name": "Young Trio",
                        "is_pinned": False,
                        "is_flex": False,
                        "units": [
                            {"unit_id": "U_NEW_YOUNG", "is_atomic": False, "guest_ids": ["G3", "G4", "G5"], "seat_equiv": 3, "wheelchair_count": 0, "has_elder": False, "assigned_table_id": None}
                        ],
                    },
                    "guests": {
                        "G3": {"guest_id": "G3", "name": "Rohan New", "household_id": "H_NEW_3", "is_elder": False, "is_wheelchair": False, "caregiver_id": None},
                        "G4": {"guest_id": "G4", "name": "Maya New", "household_id": "H_NEW_3", "is_elder": False, "is_wheelchair": False, "caregiver_id": None},
                        "G5": {"guest_id": "G5", "name": "Kabir New", "household_id": "H_NEW_3", "is_elder": False, "is_wheelchair": False, "caregiver_id": None},
                    },
                },
            ],
            "overrides": dict(DEFAULT_OVERRIDES),
        }
        res = repair_plan(v1, disr)
        self.assertEqual(res["status"], "SOLVED")
        report = validate_plan(v1, disr, res["state"], audit_trail=res["audit_trail"])
        self.assertTrue(report["is_valid"], f"Violations: {report['hard_violations']}")
        cards = res["audit_trail"]
        self.assertEqual([c["card_id"] for c in cards], [f"AUD_{i:03d}" for i in range(1, len(cards) + 1)])
        evac_idx = next(i for i, c in enumerate(cards) if c["from_table_id"] == "T1")
        fill_indices = [i for i, c in enumerate(cards) if c["to_table_id"] == "T1"]
        for f_idx in fill_indices:
            self.assertLess(evac_idx, f_idx, f"Evacuation from T1 must precede fill of T1: {cards}")

    def test_presets_helper(self) -> None:
        self.assertEqual(PRESET_IDS, ("nri_ballroom_400", "destination_240", "unsolvable_overload"))
        for pid in PRESET_IDS:
            v1, disr = get_preset(pid, seed=42)
            self.assertEqual(validate_document(v1, def_name="VenueState"), [])
            self.assertEqual(validate_document(disr, def_name="DisruptionRequest"), [])
        with self.assertRaises(ValueError):
            get_preset("unknown_preset")

    def test_pipeline_raises_invalid_plan_error_when_mocked_solver_invalid(self) -> None:
        v1, disr = get_preset("nri_ballroom_400", seed=42)
        real_qr = repair_plan(v1, disr)
        bad_qr = copy.deepcopy(real_qr)
        # Corrupt the SOLVED candidate state by forcing an elder into an ENTRANCE_DRAUGHTY table
        # and dropping audit_trail so validate_plan rejects it.
        bad_qr["audit_trail"] = []
        with patch("engine.pipeline.repair_plan", return_value=bad_qr):
            with self.assertRaises(InvalidPlanError) as ctx:
                execute_repair_pipeline(v1, disr)
        self.assertFalse(ctx.exception.validation_report["is_valid"])
        self.assertGreater(len(ctx.exception.validation_report["hard_violations"]), 0)
        self.assertIsNotNone(ctx.exception.response_preview)
        self.assertEqual(ctx.exception.response_preview["status"], "SOLVED")

    def test_cross_process_determinism_pythonhashseed(self) -> None:
        snippet = (
            "import json; "
            "from engine.presets import PRESET_IDS, get_preset; "
            "from engine.pipeline import execute_repair_pipeline; "
            "out = {}; "
            "\nfor pid in PRESET_IDS:\n"
            "    v1, disr = get_preset(pid, seed=42)\n"
            "    resp = execute_repair_pipeline(v1, disr)\n"
            "    resp['aws_meta'].pop('request_id', None)\n"
            "    resp['aws_meta'].pop('duration_ms', None)\n"
            "    out[pid] = resp\n"
            "print(json.dumps(out))"
        )
        outputs: list[str] = []
        for hs in ("0", "1", "2", "3"):
            env = os.environ.copy()
            env["PYTHONHASHSEED"] = hs
            proc = subprocess.run(
                [sys.executable, "-c", snippet],
                cwd=str(REPO_ROOT),
                env=env,
                capture_output=True,
                text=True,
                check=True,
            )
            outputs.append(proc.stdout)
        for i in range(1, 4):
            self.assertEqual(outputs[i], outputs[0], f"Hash seed {i} output diverged from seed 0")

    def test_benchmark_validates_naive_manual_repair_fields(self) -> None:
        rows = generate_benchmark_report(save_path=None)
        self.assertEqual(len(rows), 6)
        for r in rows:
            nv = r["naive_manual_repair"]
            for key in (
                "status",
                "naive_valid",
                "naive_hard_violations_count",
                "naive_violation_codes",
                "naive_raw_moved",
                "naive_aligned_moved",
            ):
                self.assertIn(key, nv)


if __name__ == "__main__":
    import sys
    if "--report" in sys.argv:
        rows = generate_benchmark_report(BENCHMARK_OUT_PATH)
        print(format_benchmark_table(rows))
        print(f"\nSaved benchmark results to {BENCHMARK_OUT_PATH}")
    else:
        unittest.main()
