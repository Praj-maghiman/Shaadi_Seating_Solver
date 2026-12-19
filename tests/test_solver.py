"""Slice 2 unit tests for L0-L4 Quiet-Repair solver, templates, and usher change sheet."""

from __future__ import annotations

import copy
import json
import unittest
from pathlib import Path

from engine.changesheet import format_usher_sheet_text
from engine.model import (
    DEFAULT_OVERRIDES,
    DISRUPTION_ADD_HOUSEHOLD,
    OVERRIDE_ACTIVATE_FLEX_ACCESSIBLE,
    OVERRIDE_ALLOW_MAIN_HALL_ELDER,
    OVERRIDE_ALLOW_UNPIN_NON_ELDER,
    ZONE_ENTRANCE_DRAUGHTY,
    ZONE_HEATED,
    ZONE_MAIN_HALL,
    build_guest_to_table_map,
)
from engine.solver import repair_plan
from engine.validator import validate_plan
from engine.venue_gen import (
    generate_destination_240,
    generate_nri_ballroom_400,
    generate_unsolvable_overload,
)
from tools.check_contract import validate_document

REPO_ROOT = Path(__file__).resolve().parent.parent
FIXTURES_DIR = REPO_ROOT / "contract" / "fixtures"


def _load_fixture(name: str) -> dict:
    with (FIXTURES_DIR / name).open("r", encoding="utf-8") as fh:
        return json.load(fh)


def _assert_schema_valid_repair_response(
    test_case: unittest.TestCase,
    v1_state: dict,
    disruption_req: dict,
    res: dict,
    report: dict,
) -> None:
    resp = {
        "event_id": v1_state["event_id"],
        "version": v1_state["version"] + 1,
        "status": res["status"],
        "quiet_repair": {
            "state": res["state"],
            "validation": report,
            "audit_trail": res["audit_trail"],
            "usher_change_sheet": res["usher_change_sheet"],
            "blocker_diagnostics": res["blocker_diagnostics"],
        },
        "full_resolve_baseline": None,
        "aws_meta": {
            "request_id": "req-test-solver",
            "duration_ms": int(res["solve_ms"]),
            "dynamodb_version": v1_state["version"],
            "execution_mode": "LOCAL_SOLVER",
        },
    }
    errs = validate_document(resp, def_name="RepairResponse")
    test_case.assertEqual(errs, [], f"RepairResponse schema errors: {errs}")


class TestQuietRepairSolver(unittest.TestCase):
    def test_level_0_direct_fit(self) -> None:
        v1 = _load_fixture("venue_v1.json")
        disr = {
            "event_id": v1["event_id"],
            "base_version": 1,
            "scenario_label": "Late non-elder couple direct fit",
            "disruptions": [
                {
                    "type": DISRUPTION_ADD_HOUSEHOLD,
                    "household": {
                        "household_id": "H_LATE_COUPLE",
                        "name": "Sen Couple",
                        "is_pinned": False,
                        "is_flex": False,
                        "units": [
                            {
                                "unit_id": "U_SEN_1",
                                "is_atomic": False,
                                "guest_ids": ["G901", "G902"],
                                "seat_equiv": 2,
                                "wheelchair_count": 0,
                                "has_elder": False,
                                "assigned_table_id": None,
                            }
                        ],
                    },
                    "guests": {
                        "G901": {
                            "guest_id": "G901",
                            "name": "Amit Sen",
                            "household_id": "H_LATE_COUPLE",
                            "is_elder": False,
                            "is_wheelchair": False,
                            "caregiver_id": None,
                        },
                        "G902": {
                            "guest_id": "G902",
                            "name": "Naina Sen",
                            "household_id": "H_LATE_COUPLE",
                            "is_elder": False,
                            "is_wheelchair": False,
                            "caregiver_id": None,
                        },
                    },
                }
            ],
            "overrides": dict(DEFAULT_OVERRIDES),
        }
        res = repair_plan(v1, disr)
        self.assertEqual(res["status"], "SOLVED")
        self.assertEqual(res["escalation_level"], 0)
        report = validate_plan(v1, disr, res["state"], audit_trail=res["audit_trail"])
        self.assertTrue(report["is_valid"], f"Violations: {report['hard_violations']}")
        self.assertEqual(report["soft_metrics"]["moved_guests"], 0)
        _assert_schema_valid_repair_response(self, v1, disr, res, report)

    def test_level_1_eviction_on_golden_fixture(self) -> None:
        v1 = _load_fixture("venue_v1.json")
        change = _load_fixture("change_late_rsvp.json")
        res = repair_plan(v1, change)
        self.assertEqual(res["status"], "SOLVED")
        report = validate_plan(v1, change, res["state"], audit_trail=res["audit_trail"])
        self.assertTrue(report["is_valid"], f"Violations: {report['hard_violations']}")
        self.assertGreater(report["soft_metrics"]["moved_guests"], 0)
        self.assertTrue(len(res["usher_change_sheet"]) >= 2)
        sheet_txt = format_usher_sheet_text(res["usher_change_sheet"])
        self.assertIn("USHER CHANGE SHEET", sheet_txt)
        _assert_schema_valid_repair_response(self, v1, change, res, report)

    def test_level_2_two_hop_ejection_chain(self) -> None:
        # Construct a tight venue where:
        # - T1 (HEATED, cap 6) is 100% full: pinned elder pair (3) + non-elder U_WARM_MOV (3, has feud with T3 guest)
        # - T2 (MAIN_HALL, cap 6) is 100% full: standard U_MID_STD (3) + U_MID_MOV (3)
        # - T3 (ENTRANCE_DRAUGHTY, cap 6) has U_ENT (3) + 3 free seats; U_ENT excludes U_WARM_MOV!
        # Incoming: U_NEW_ELDER (3 seats, HEATED required).
        # U_WARM_MOV cannot go directly to T3 (exclusion with G_ENT on T3), and T2 is full ->
        # Forces 2-hop chain: U_MID_MOV (T2 -> T3), U_WARM_MOV (T1 -> T2), U_NEW_ELDER -> T1!
        v1 = {
            "event_id": "EVT_L2_CHAIN",
            "version": 1,
            "tables": [
                {
                    "table_id": "T1",
                    "label": "Heated 1",
                    "zone": ZONE_HEATED,
                    "capacity": 6,
                    "is_accessible": True,
                    "max_wheelchairs": 1,
                    "is_flex_table": False,
                    "adjacent_ids": ["T2"],
                },
                {
                    "table_id": "T2",
                    "label": "Main Hall 1",
                    "zone": ZONE_MAIN_HALL,
                    "capacity": 6,
                    "is_accessible": False,
                    "max_wheelchairs": 0,
                    "is_flex_table": False,
                    "adjacent_ids": ["T1", "T3"],
                },
                {
                    "table_id": "T3",
                    "label": "Entrance Breeze",
                    "zone": ZONE_ENTRANCE_DRAUGHTY,
                    "capacity": 6,
                    "is_accessible": False,
                    "max_wheelchairs": 0,
                    "is_flex_table": False,
                    "adjacent_ids": ["T2"],
                },
            ],
            "guests": {
                "G01": {"guest_id": "G01", "name": "Dadi Pinned", "household_id": "H_PIN", "is_elder": True, "is_wheelchair": True, "caregiver_id": "G02"},
                "G02": {"guest_id": "G02", "name": "Caregiver Pinned", "household_id": "H_PIN", "is_elder": False, "is_wheelchair": False, "caregiver_id": None},
                "G03": {"guest_id": "G03", "name": "Warm Mov 1", "household_id": "H_WARM_MOV", "is_elder": False, "is_wheelchair": False, "caregiver_id": None},
                "G04": {"guest_id": "G04", "name": "Warm Mov 2", "household_id": "H_WARM_MOV", "is_elder": False, "is_wheelchair": False, "caregiver_id": None},
                "G05": {"guest_id": "G05", "name": "Warm Mov 3", "household_id": "H_WARM_MOV", "is_elder": False, "is_wheelchair": False, "caregiver_id": None},
                "G06": {"guest_id": "G06", "name": "Mid Pinned 1", "household_id": "H_MID_PIN", "is_elder": False, "is_wheelchair": False, "caregiver_id": None},
                "G07": {"guest_id": "G07", "name": "Mid Pinned 2", "household_id": "H_MID_PIN", "is_elder": False, "is_wheelchair": False, "caregiver_id": None},
                "G08": {"guest_id": "G08", "name": "Mid Pinned 3", "household_id": "H_MID_PIN", "is_elder": False, "is_wheelchair": False, "caregiver_id": None},
                "G09": {"guest_id": "G09", "name": "Mid Mov 1", "household_id": "H_MID_MOV", "is_elder": False, "is_wheelchair": False, "caregiver_id": None},
                "G10": {"guest_id": "G10", "name": "Mid Mov 2", "household_id": "H_MID_MOV", "is_elder": False, "is_wheelchair": False, "caregiver_id": None},
                "G11": {"guest_id": "G11", "name": "Mid Mov 3", "household_id": "H_MID_MOV", "is_elder": False, "is_wheelchair": False, "caregiver_id": None},
                "G12": {"guest_id": "G12", "name": "Ent Blocker 1", "household_id": "H_ENT", "is_elder": False, "is_wheelchair": False, "caregiver_id": None},
                "G13": {"guest_id": "G13", "name": "Ent Blocker 2", "household_id": "H_ENT", "is_elder": False, "is_wheelchair": False, "caregiver_id": None},
                "G14": {"guest_id": "G14", "name": "Ent Blocker 3", "household_id": "H_ENT", "is_elder": False, "is_wheelchair": False, "caregiver_id": None},
            },
            "households": [
                {
                    "household_id": "H_PIN",
                    "name": "Pinned Warm",
                    "is_pinned": True,
                    "is_flex": False,
                    "units": [
                        {"unit_id": "U_PIN", "is_atomic": True, "guest_ids": ["G01", "G02"], "seat_equiv": 3, "wheelchair_count": 1, "has_elder": True, "assigned_table_id": "T1"}
                    ],
                },
                {
                    "household_id": "H_WARM_MOV",
                    "name": "Warm Movable",
                    "is_pinned": False,
                    "is_flex": False,
                    "units": [
                        {"unit_id": "U_WARM_MOV", "is_atomic": False, "guest_ids": ["G03", "G04", "G05"], "seat_equiv": 3, "wheelchair_count": 0, "has_elder": False, "assigned_table_id": "T1"}
                    ],
                },
                {
                    "household_id": "H_MID_PIN",
                    "name": "Mid Pinned",
                    "is_pinned": True,
                    "is_flex": False,
                    "units": [
                        {"unit_id": "U_MID_PIN", "is_atomic": False, "guest_ids": ["G06", "G07", "G08"], "seat_equiv": 3, "wheelchair_count": 0, "has_elder": False, "assigned_table_id": "T2"}
                    ],
                },
                {
                    "household_id": "H_MID_MOV",
                    "name": "Mid Flex",
                    "is_pinned": False,
                    "is_flex": True,
                    "units": [
                        {"unit_id": "U_MID_MOV", "is_atomic": False, "guest_ids": ["G09", "G10", "G11"], "seat_equiv": 3, "wheelchair_count": 0, "has_elder": False, "assigned_table_id": "T2"}
                    ],
                },
                {
                    "household_id": "H_ENT",
                    "name": "Entrance Crew",
                    "is_pinned": True,
                    "is_flex": False,
                    "units": [
                        {"unit_id": "U_ENT", "is_atomic": False, "guest_ids": ["G12", "G13", "G14"], "seat_equiv": 3, "wheelchair_count": 0, "has_elder": False, "assigned_table_id": "T3"}
                    ],
                },
            ],
            "exclusions": [
                {"guest_a": "G03", "guest_b": "G12", "label": "Cannot share entrance table"}
            ],
        }
        disr = {
            "event_id": "EVT_L2_CHAIN",
            "base_version": 1,
            "scenario_label": "Late elder trio forcing 2-hop cascade",
            "disruptions": [
                {
                    "type": DISRUPTION_ADD_HOUSEHOLD,
                    "household": {
                        "household_id": "H_NEW_ELD",
                        "name": "New Elders",
                        "is_pinned": False,
                        "is_flex": False,
                        "units": [
                            {"unit_id": "U_NEW_ELD", "is_atomic": True, "guest_ids": ["G15", "G16", "G17"], "seat_equiv": 3, "wheelchair_count": 0, "has_elder": True, "assigned_table_id": None}
                        ],
                    },
                    "guests": {
                        "G15": {"guest_id": "G15", "name": "Nana New", "household_id": "H_NEW_ELD", "is_elder": True, "is_wheelchair": False, "caregiver_id": None},
                        "G16": {"guest_id": "G16", "name": "Nani New", "household_id": "H_NEW_ELD", "is_elder": True, "is_wheelchair": False, "caregiver_id": None},
                        "G17": {"guest_id": "G17", "name": "Son New", "household_id": "H_NEW_ELD", "is_elder": False, "is_wheelchair": False, "caregiver_id": None},
                    },
                }
            ],
            "overrides": dict(DEFAULT_OVERRIDES),
        }
        res = repair_plan(v1, disr)
        self.assertEqual(res["status"], "SOLVED")
        self.assertEqual(res["escalation_level"], 2)
        self.assertTrue(any(r.get("hop_depth") == 2 for r in res["move_records"]))
        self.assertTrue(any(c.get("reason_code") == "TWO_HOP_CASCADE" for c in res["audit_trail"]))
        report = validate_plan(v1, disr, res["state"], audit_trail=res["audit_trail"])
        self.assertTrue(report["is_valid"], f"Violations: {report['hard_violations']}")
        _assert_schema_valid_repair_response(self, v1, disr, res, report)

    def test_level_3_controlled_split_preserves_atomic(self) -> None:
        # T1 (HEATED + ACCESSIBLE, cap 8): Pinned elder pair (3) + pinned elder trio (3) -> only 2 free?
        # Wait: make T1 (HEATED + ACCESSIBLE, cap 8): Pinned elder trio (3) + movable non-elder pair (2) -> 5/8 (3 free, 5 max if evicted)
        # T2 (MAIN_HALL, cap 8): 4 guests -> 4 free.
        # Incoming 6-person household: U_INC_WC (3-seat atomic wheelchair pair) + U_INC_REL (3-seat non-atomic relatives, non-elder).
        # No single HEATED+ACCESSIBLE table can free 6+ seats (max available on T1 is 5), forcing L3 split!
        v1 = {
            "event_id": "EVT_L3_SPLIT",
            "version": 1,
            "tables": [
                {
                    "table_id": "T1",
                    "label": "Heated Accessible 1",
                    "zone": ZONE_HEATED,
                    "capacity": 8,
                    "is_accessible": True,
                    "max_wheelchairs": 1,
                    "is_flex_table": False,
                    "adjacent_ids": ["T2"],
                },
                {
                    "table_id": "T2",
                    "label": "Main Hall Adjacent",
                    "zone": ZONE_MAIN_HALL,
                    "capacity": 8,
                    "is_accessible": False,
                    "max_wheelchairs": 0,
                    "is_flex_table": False,
                    "adjacent_ids": ["T1"],
                },
            ],
            "guests": {
                "G01": {"guest_id": "G01", "name": "VIP Elder 1", "household_id": "H_VIP", "is_elder": True, "is_wheelchair": False, "caregiver_id": None},
                "G02": {"guest_id": "G02", "name": "VIP Elder 2", "household_id": "H_VIP", "is_elder": True, "is_wheelchair": False, "caregiver_id": None},
                "G03": {"guest_id": "G03", "name": "VIP Elder 3", "household_id": "H_VIP", "is_elder": True, "is_wheelchair": False, "caregiver_id": None},
                "G04": {"guest_id": "G04", "name": "Movable A", "household_id": "H_MOV", "is_elder": False, "is_wheelchair": False, "caregiver_id": None},
                "G05": {"guest_id": "G05", "name": "Movable B", "household_id": "H_MOV", "is_elder": False, "is_wheelchair": False, "caregiver_id": None},
                "G06": {"guest_id": "G06", "name": "Hall 1", "household_id": "H_HALL", "is_elder": False, "is_wheelchair": False, "caregiver_id": None},
                "G07": {"guest_id": "G07", "name": "Hall 2", "household_id": "H_HALL", "is_elder": False, "is_wheelchair": False, "caregiver_id": None},
                "G08": {"guest_id": "G08", "name": "Hall 3", "household_id": "H_HALL", "is_elder": False, "is_wheelchair": False, "caregiver_id": None},
                "G09": {"guest_id": "G09", "name": "Hall 4", "household_id": "H_HALL", "is_elder": False, "is_wheelchair": False, "caregiver_id": None},
            },
            "households": [
                {
                    "household_id": "H_VIP",
                    "name": "VIP Elders",
                    "is_pinned": True,
                    "is_flex": False,
                    "units": [
                        {"unit_id": "U_VIP", "is_atomic": False, "guest_ids": ["G01", "G02", "G03"], "seat_equiv": 3, "wheelchair_count": 0, "has_elder": True, "assigned_table_id": "T1"}
                    ],
                },
                {
                    "household_id": "H_MOV",
                    "name": "Movable Pair",
                    "is_pinned": False,
                    "is_flex": False,
                    "units": [
                        {"unit_id": "U_MOV", "is_atomic": False, "guest_ids": ["G04", "G05"], "seat_equiv": 2, "wheelchair_count": 0, "has_elder": False, "assigned_table_id": "T1"}
                    ],
                },
                {
                    "household_id": "H_HALL",
                    "name": "Hall Crew",
                    "is_pinned": False,
                    "is_flex": False,
                    "units": [
                        {"unit_id": "U_HALL", "is_atomic": False, "guest_ids": ["G06", "G07", "G08", "G09"], "seat_equiv": 4, "wheelchair_count": 0, "has_elder": False, "assigned_table_id": "T2"}
                    ],
                },
            ],
            "exclusions": [],
        }
        disr = {
            "event_id": "EVT_L3_SPLIT",
            "base_version": 1,
            "scenario_label": "Split 6-seat wheelchair household preserving atomic pair",
            "disruptions": [
                {
                    "type": DISRUPTION_ADD_HOUSEHOLD,
                    "household": {
                        "household_id": "H_INC_6",
                        "name": "Bhatt Extended Family",
                        "is_pinned": False,
                        "is_flex": False,
                        "units": [
                            {"unit_id": "U_INC_WC", "is_atomic": True, "guest_ids": ["G10", "G11"], "seat_equiv": 3, "wheelchair_count": 1, "has_elder": True, "assigned_table_id": None},
                            {"unit_id": "U_INC_REL", "is_atomic": False, "guest_ids": ["G12", "G13", "G14"], "seat_equiv": 3, "wheelchair_count": 0, "has_elder": False, "assigned_table_id": None},
                        ],
                    },
                    "guests": {
                        "G10": {"guest_id": "G10", "name": "Dadi Bhatt", "household_id": "H_INC_6", "is_elder": True, "is_wheelchair": True, "caregiver_id": "G11"},
                        "G11": {"guest_id": "G11", "name": "Kunal Bhatt", "household_id": "H_INC_6", "is_elder": False, "is_wheelchair": False, "caregiver_id": None},
                        "G12": {"guest_id": "G12", "name": "Ritu Bhatt", "household_id": "H_INC_6", "is_elder": False, "is_wheelchair": False, "caregiver_id": None},
                        "G13": {"guest_id": "G13", "name": "Nitin Bhatt", "household_id": "H_INC_6", "is_elder": False, "is_wheelchair": False, "caregiver_id": None},
                        "G14": {"guest_id": "G14", "name": "Tara Bhatt", "household_id": "H_INC_6", "is_elder": False, "is_wheelchair": False, "caregiver_id": None},
                    },
                }
            ],
            "overrides": dict(DEFAULT_OVERRIDES),
        }
        res = repair_plan(v1, disr)
        self.assertEqual(res["status"], "SOLVED")
        self.assertGreaterEqual(res["escalation_level"], 3)
        g2t = build_guest_to_table_map(res["state"])
        self.assertEqual(g2t["G10"], "T1")
        self.assertEqual(g2t["G11"], "T1")
        self.assertEqual(g2t["G12"], "T2")
        report = validate_plan(v1, disr, res["state"], audit_trail=res["audit_trail"])
        self.assertTrue(report["is_valid"], f"Violations: {report['hard_violations']}")
        _assert_schema_valid_repair_response(self, v1, disr, res, report)

    def test_level_4_unsolvable_blocker_and_real_override(self) -> None:
        v1, disr = generate_unsolvable_overload(seed=42)
        res = repair_plan(v1, disr)
        self.assertEqual(res["status"], "UNSOLVABLE")
        self.assertIsNone(res["state"])
        self.assertIsNotNone(res["blocker_diagnostics"])
        bd = res["blocker_diagnostics"]
        self.assertEqual(len(bd["override_previews"]), 3)
        self.assertEqual(
            {p["override_key"] for p in bd["override_previews"]},
            {"allow_main_hall_elder", "allow_unpin_non_elder", "activate_flex_accessible"},
        )
        feasible_previews = [p for p in bd["override_previews"] if p["predicted_status"] == "SOLVED"]
        self.assertGreater(len(feasible_previews), 0, f"Expected >=1 feasible preview, got: {bd['override_previews']}")

        # Validate schema of UNSOLVABLE response
        bad_report = validate_plan(v1, disr, None)
        _assert_schema_valid_repair_response(self, v1, disr, res, bad_report)

        # Actually re-run with the feasible previewed override (allow_main_hall_elder=True)
        chosen_key = feasible_previews[0]["override_key"]
        self.assertEqual(chosen_key, OVERRIDE_ALLOW_MAIN_HALL_ELDER)
        ov = dict(DEFAULT_OVERRIDES)
        ov[chosen_key] = True
        res_ov = repair_plan(v1, disr, overrides=ov)
        self.assertEqual(res_ov["status"], "SOLVED")
        rep_ov = validate_plan(v1, disr, res_ov["state"], overrides=ov, audit_trail=res_ov["audit_trail"])
        self.assertTrue(rep_ov["is_valid"], f"Override solve violations: {rep_ov['hard_violations']}")
        _assert_schema_valid_repair_response(self, v1, disr, res_ov, rep_ov)

    def test_nri_400_seed_42_quiet_repair(self) -> None:
        v1, disr = generate_nri_ballroom_400(seed=42)
        res = repair_plan(v1, disr)
        self.assertEqual(res["status"], "SOLVED")
        self.assertLessEqual(res["solve_ms"], 500)

        report = validate_plan(v1, disr, res["state"], audit_trail=res["audit_trail"])
        self.assertTrue(report["is_valid"], f"Violations: {report['hard_violations']}")
        self.assertLessEqual(report["soft_metrics"]["moved_guests"], 20)
        self.assertGreater(report["soft_metrics"]["moved_guests"], 0)

        # Verify every audit card has a non-empty template sentence and covers moved guests
        for card in res["audit_trail"]:
            self.assertTrue(bool(card["summary"].strip()))
        self.assertTrue(len(res["usher_change_sheet"]) > 0)

        moved_from_sheet = sum(
            row["guest_count"] for row in res["usher_change_sheet"] if row["action"] == "MOVE"
        )
        self.assertEqual(moved_from_sheet, report["soft_metrics"]["moved_guests"])
        _assert_schema_valid_repair_response(self, v1, disr, res, report)

    def test_destination_240_heater_failure(self) -> None:
        v1, disr = generate_destination_240(seed=42)
        res = repair_plan(v1, disr)
        self.assertEqual(res["status"], "SOLVED")
        self.assertLessEqual(res["solve_ms"], 500)

        report = validate_plan(v1, disr, res["state"], audit_trail=res["audit_trail"])
        self.assertTrue(report["is_valid"], f"Violations: {report['hard_violations']}")

        table_zones = {t["table_id"]: t["zone"] for t in res["state"]["tables"]}
        g2t = build_guest_to_table_map(res["state"])
        for gid, gobj in res["state"]["guests"].items():
            if gobj["is_elder"]:
                self.assertNotEqual(table_zones[g2t[gid]], ZONE_ENTRANCE_DRAUGHTY)
            if gobj.get("caregiver_id"):
                self.assertEqual(g2t[gid], g2t[gobj["caregiver_id"]])
        _assert_schema_valid_repair_response(self, v1, disr, res, report)

    def test_audit_fallback_zero_fire(self) -> None:
        # 1. NRI 400 (seeds 42, 101, 202)
        for seed in (42, 101, 202):
            v1, disr = generate_nri_ballroom_400(seed=seed)
            res = repair_plan(v1, disr)
            self.assertEqual(res["status"], "SOLVED")
            self.assertEqual(
                res["audit_fallback_count"],
                0,
                f"nri_ballroom_400 seed={seed} triggered audit fallback",
            )

        # 2. Destination 240 (seeds 42, 101, 202)
        for seed in (42, 101, 202):
            v1, disr = generate_destination_240(seed=seed)
            res = repair_plan(v1, disr)
            self.assertEqual(res["status"], "SOLVED")
            self.assertEqual(
                res["audit_fallback_count"],
                0,
                f"destination_240 seed={seed} triggered audit fallback",
            )

        # 3. Unsolvable overload + overrides
        v1_u, disr_u = generate_unsolvable_overload(seed=42)
        for ov_key in (
            OVERRIDE_ALLOW_MAIN_HALL_ELDER,
            OVERRIDE_ALLOW_UNPIN_NON_ELDER,
            OVERRIDE_ACTIVATE_FLEX_ACCESSIBLE,
        ):
            ov = dict(DEFAULT_OVERRIDES)
            ov[ov_key] = True
            res_u = repair_plan(v1_u, disr_u, overrides=ov)
            self.assertEqual(
                res_u["audit_fallback_count"],
                0,
                f"unsolvable_overload override={ov_key} triggered audit fallback",
            )

        # 4. Golden fixture
        v1_g = _load_fixture("venue_v1.json")
        change_g = _load_fixture("change_late_rsvp.json")
        res_g = repair_plan(v1_g, change_g)
        self.assertEqual(res_g["status"], "SOLVED")
        self.assertEqual(
            res_g["audit_fallback_count"],
            0,
            "Golden fixture triggered audit fallback",
        )


if __name__ == "__main__":
    unittest.main()
