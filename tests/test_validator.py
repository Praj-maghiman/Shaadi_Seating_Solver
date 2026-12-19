"""Slice 1 unit tests for validator, Hungarian aligner, and deterministic venue generators."""

from __future__ import annotations

import ast
import copy
import json
import random
import unittest
from pathlib import Path

from engine.hungarian import aligned_move_count
from engine.model import (
    ZONE_ENTRANCE_DRAUGHTY,
    ZONE_HEATED,
    build_guest_to_table_map,
    compute_table_loads,
)
from engine.validator import validate_plan
from engine.venue_gen import (
    generate_destination_240,
    generate_nri_ballroom_400,
    generate_unsolvable_overload,
)
from tools.check_contract import validate_document

REPO_ROOT = Path(__file__).resolve().parent.parent
FIXTURES_DIR = REPO_ROOT / "contract" / "fixtures"
VALIDATOR_PATH = REPO_ROOT / "engine" / "validator.py"


def _load_fixture(name: str) -> dict:
    with (FIXTURES_DIR / name).open("r", encoding="utf-8") as fh:
        return json.load(fh)


def _assert_validation_report_schema(test_case: unittest.TestCase, report: dict) -> None:
    errs = validate_document(report, def_name="ValidationReport")
    test_case.assertEqual(errs, [], f"ValidationReport schema errors: {errs}")


class TestValidatorAndSlice1(unittest.TestCase):
    def test_golden_fixture_v1_valid(self) -> None:
        v1 = _load_fixture("venue_v1.json")
        report = validate_plan(v1, [], copy.deepcopy(v1))
        _assert_validation_report_schema(self, report)
        self.assertTrue(report["is_valid"], f"Expected valid venue_v1.json, got: {report['hard_violations']}")
        self.assertEqual(report["hard_violations"], [])
        self.assertEqual(report["soft_metrics"]["moved_guests"], 0)

    def test_golden_fixture_result_v2_valid(self) -> None:
        v1 = _load_fixture("venue_v1.json")
        change = _load_fixture("change_late_rsvp.json")
        result_v2 = _load_fixture("result_v2.json")
        qr = result_v2["quiet_repair"]
        report = validate_plan(v1, change, qr["state"], is_baseline=False, audit_trail=qr["audit_trail"])
        _assert_validation_report_schema(self, report)
        self.assertTrue(report["is_valid"], f"Expected valid result_v2, got: {report['hard_violations']}")
        self.assertEqual(report["soft_metrics"]["moved_guests"], 6)

    def test_seed_42_nri_400_valid_saturated_and_schema_compliant(self) -> None:
        v1, disr = generate_nri_ballroom_400(seed=42)
        v1_dup, disr_dup = generate_nri_ballroom_400(seed=42)
        self.assertEqual(v1, v1_dup)
        self.assertEqual(disr, disr_dup)

        self.assertEqual(validate_document(v1, def_name="VenueState"), [])
        self.assertEqual(validate_document(disr, def_name="DisruptionRequest"), [])

        self.assertEqual(len(v1["guests"]), 400)
        self.assertEqual(len(v1["tables"]), 44)

        report = validate_plan(v1, [], copy.deepcopy(v1))
        _assert_validation_report_schema(self, report)
        self.assertTrue(report["is_valid"], f"Unexpected violations: {report['hard_violations']}")

        # Verify symmetric adjacency
        adj_map = {t["table_id"]: set(t["adjacent_ids"]) for t in v1["tables"]}
        for tid, neighbors in adj_map.items():
            self.assertNotIn(tid, neighbors)
            for nb in neighbors:
                self.assertIn(tid, adj_map[nb])

        # Verify HEATED saturation >= 95% (<= 2 empty seat_equiv across 12 heated tables)
        # and every HEATED + ACCESSIBLE table has < 3 free seat_equiv
        loads = compute_table_loads(v1)
        heated_tables = [t for t in v1["tables"] if t["zone"] == ZONE_HEATED]
        self.assertEqual(len(heated_tables), 12)
        heated_cap = sum(t["capacity"] for t in heated_tables)
        heated_used = sum(loads[t["table_id"]]["seat_equiv"] for t in heated_tables)
        heated_free = heated_cap - heated_used
        self.assertGreaterEqual(heated_used / heated_cap, 0.95)
        self.assertLessEqual(heated_free, 2)

        heated_acc = [t for t in heated_tables if t["is_accessible"]]
        self.assertEqual(len(heated_acc), 4)
        for tbl in heated_acc:
            self.assertLess(loads[tbl["table_id"]]["free_seats"], 3)

        # Verify demographic & structural targets
        wc_count = sum(1 for g in v1["guests"].values() if g["is_wheelchair"])
        non_wc_elders = sum(1 for g in v1["guests"].values() if g["is_elder"] and not g["is_wheelchair"])
        pinned_hh = sum(1 for hh in v1["households"] if hh["is_pinned"])
        flex_hh = sum(1 for hh in v1["households"] if hh["is_flex"])
        flex_tables = [t for t in v1["tables"] if t["is_flex_table"]]

        self.assertTrue(8 <= wc_count <= 10, f"wc_count={wc_count}")
        self.assertTrue(20 <= non_wc_elders <= 26, f"non_wc_elders={non_wc_elders}")
        self.assertEqual(pinned_hh, 6)
        self.assertTrue(18 <= flex_hh <= 22, f"flex_hh={flex_hh}")
        self.assertTrue(15 <= len(v1["exclusions"]) <= 18, f"exclusions={len(v1['exclusions'])}")
        self.assertEqual(len(flex_tables), 2)
        for ft in flex_tables:
            self.assertEqual(loads[ft["table_id"]]["guest_count"], 0)

        # Verify movable non-elder seats exist inside HEATED tables
        heated_ids = {t["table_id"] for t in heated_tables}
        movable_heated_seats = 0
        for hh in v1["households"]:
            if hh["is_pinned"]:
                continue
            for u in hh["units"]:
                if u["assigned_table_id"] in heated_ids and not u["has_elder"] and u["wheelchair_count"] == 0:
                    movable_heated_seats += u["seat_equiv"]
        self.assertGreaterEqual(movable_heated_seats, 14)

        # Verify disruptions: Kapoor + Uncle Verma vs Uncle Mehra sharing a HEATED table
        g2t = build_guest_to_table_map(v1)
        add_hh = next(d for d in disr["disruptions"] if d["type"] == "ADD_HOUSEHOLD")
        self.assertEqual(add_hh["household"]["units"][0]["seat_equiv"], 3)
        self.assertEqual(add_hh["household"]["units"][1]["seat_equiv"], 4)
        add_ex = next(d for d in disr["disruptions"] if d["type"] == "ADD_EXCLUSION")
        ga = add_ex["exclusion"]["guest_a"]
        gb = add_ex["exclusion"]["guest_b"]
        self.assertIn(g2t[ga], heated_ids)
        self.assertEqual(g2t[ga], g2t[gb])
        self.assertNotEqual(v1["guests"][ga]["household_id"], v1["guests"][gb]["household_id"])

    def test_destination_240_and_unsolvable_valid_and_schema_compliant(self) -> None:
        v1_d, disr_d = generate_destination_240(seed=42)
        self.assertEqual(validate_document(v1_d, def_name="VenueState"), [])
        self.assertEqual(validate_document(disr_d, def_name="DisruptionRequest"), [])
        self.assertEqual(len(v1_d["guests"]), 240)
        self.assertEqual(len(v1_d["tables"]), 26)
        rep_d = validate_plan(v1_d, [], copy.deepcopy(v1_d))
        _assert_validation_report_schema(self, rep_d)
        self.assertTrue(rep_d["is_valid"], f"Dest 240 invalid: {rep_d['hard_violations']}")

        # Verify Patio Heater Failure downgrades 2 HEATED tables containing elders
        downgrades = [d for d in disr_d["disruptions"] if d["type"] == "DOWNGRADE_TABLE_ZONE"]
        self.assertEqual(len(downgrades), 2)
        loads_d = compute_table_loads(v1_d)
        for dg in downgrades:
            self.assertEqual(dg["new_zone"], ZONE_ENTRANCE_DRAUGHTY)
            self.assertGreater(loads_d[dg["table_id"]]["elder_count"], 0)

        v1_u, disr_u = generate_unsolvable_overload(seed=42)
        self.assertEqual(validate_document(v1_u, def_name="VenueState"), [])
        self.assertEqual(validate_document(disr_u, def_name="DisruptionRequest"), [])
        rep_u = validate_plan(v1_u, [], copy.deepcopy(v1_u))
        _assert_validation_report_schema(self, rep_u)
        self.assertTrue(rep_u["is_valid"], f"Unsolvable v1 invalid: {rep_u['hard_violations']}")

        # Verify every HEATED+ACCESSIBLE table is 100% locked with pinned/elder/wheelchair guests
        loads_u = compute_table_loads(v1_u)
        heated_acc_u = [t for t in v1_u["tables"] if t["zone"] == ZONE_HEATED and t["is_accessible"]]
        self.assertGreater(len(heated_acc_u), 0)
        heated_acc_ids = {t["table_id"] for t in heated_acc_u}
        for tbl in heated_acc_u:
            self.assertEqual(loads_u[tbl["table_id"]]["free_seats"], 0)
        for hh in v1_u["households"]:
            for u in hh["units"]:
                if u["assigned_table_id"] in heated_acc_ids:
                    self.assertTrue(hh["is_pinned"] or u["has_elder"] or u["wheelchair_count"] > 0)

    def test_adversarial_mutations_8_of_8(self) -> None:
        base_v1 = _load_fixture("venue_v1.json")

        def _find_unit(state: dict, uid: str) -> tuple[dict, dict]:
            for hh in state["households"]:
                for u in hh["units"]:
                    if u["unit_id"] == uid:
                        return hh, u
            raise KeyError(uid)

        # 1. H1_CAPACITY: Move U_BOSE_1 (4 seats) onto T1 (already 10/10)
        m1 = copy.deepcopy(base_v1)
        _, u_bose = _find_unit(m1, "U_BOSE_1")
        u_bose["assigned_table_id"] = "T1"
        r1 = validate_plan(base_v1, [], m1, is_baseline=True)
        _assert_validation_report_schema(self, r1)
        self.assertFalse(r1["is_valid"])
        self.assertTrue(any("H1_CAPACITY" in v["message"] and v["code"] == "H1" for v in r1["hard_violations"]))

        # 2. H1_WHEELCHAIR_CAP: Make G03 wheelchair at T1 (max_wheelchairs=1 -> now 2)
        m2 = copy.deepcopy(base_v1)
        m2["guests"]["G03"]["is_wheelchair"] = True
        v1_m2 = copy.deepcopy(m2)
        r2 = validate_plan(v1_m2, [], m2, is_baseline=True)
        _assert_validation_report_schema(self, r2)
        self.assertFalse(r2["is_valid"])
        self.assertTrue(any("H1_WHEELCHAIR_CAP" in v["message"] and v["code"] == "H1" for v in r2["hard_violations"]))

        # 3. H2_ACCESSIBLE: Seat wheelchair unit U_SHARMA_1 at non-accessible T4
        m3 = copy.deepcopy(base_v1)
        _, u_sh1 = _find_unit(m3, "U_SHARMA_1")
        u_sh1["assigned_table_id"] = "T4"
        r3 = validate_plan(base_v1, [], m3, is_baseline=True)
        _assert_validation_report_schema(self, r3)
        self.assertFalse(r3["is_valid"])
        self.assertTrue(any("H2_ACCESSIBLE" in v["message"] and v["code"] == "H2" for v in r3["hard_violations"]))

        # 4. H3_ELDER_DRAUGHT: Seat elder unit U_VERMA_1 at T5 (ENTRANCE_DRAUGHTY)
        m4 = copy.deepcopy(base_v1)
        _, u_verma = _find_unit(m4, "U_VERMA_1")
        u_verma["assigned_table_id"] = "T5"
        r4 = validate_plan(base_v1, [], m4, is_baseline=True)
        _assert_validation_report_schema(self, r4)
        self.assertFalse(r4["is_valid"])
        self.assertTrue(any("H3_ELDER_DRAUGHT" in v["message"] and v["code"] == "H3" for v in r4["hard_violations"]))

        # 5. H4_EXCLUSION: Move U_RAO_1 (G29) onto T1 alongside G09 (excluded pair G09-G29)
        m5 = copy.deepcopy(base_v1)
        _, u_rao = _find_unit(m5, "U_RAO_1")
        u_rao["assigned_table_id"] = "T1"
        r5 = validate_plan(base_v1, [], m5, is_baseline=True)
        _assert_validation_report_schema(self, r5)
        self.assertFalse(r5["is_valid"])
        self.assertTrue(any("H4_EXCLUSION" in v["message"] and v["code"] == "H4" for v in r5["hard_violations"]))

        # 6. H5_CAREGIVER: Split G01 (wheelchair) from caregiver G02 across T1 and T3
        m6 = copy.deepcopy(base_v1)
        hh_sharma, u_sh1_m6 = _find_unit(m6, "U_SHARMA_1")
        u_sh1_m6["guest_ids"] = ["G01"]
        u_sh1_m6["seat_equiv"] = 1
        hh_sharma["units"].append(
            {
                "unit_id": "U_SHARMA_CG_SPLIT",
                "is_atomic": False,
                "guest_ids": ["G02"],
                "seat_equiv": 1,
                "wheelchair_count": 0,
                "has_elder": False,
                "assigned_table_id": "T3",
            }
        )
        r6 = validate_plan(base_v1, [], m6, is_baseline=True)
        _assert_validation_report_schema(self, r6)
        self.assertFalse(r6["is_valid"])
        self.assertTrue(any("H5_CAREGIVER" in v["message"] and v["code"] == "H5" for v in r6["hard_violations"]))

        # 7. H6_PINNED: Move pinned VIP household H_PATEL from T2 to T3
        m7 = copy.deepcopy(base_v1)
        _, u_patel = _find_unit(m7, "U_PATEL_1")
        u_patel["assigned_table_id"] = "T3"
        r7 = validate_plan(base_v1, [], m7, is_baseline=True)
        _assert_validation_report_schema(self, r7)
        self.assertFalse(r7["is_valid"])
        self.assertTrue(any("H6_PINNED" in v["message"] and v["code"] == "H6" for v in r7["hard_violations"]))

        # 8. AUDIT_COMPLETENESS: Move U_NAIR_1 from T2 to T3 with empty audit_trail
        m8 = copy.deepcopy(base_v1)
        _, u_nair = _find_unit(m8, "U_NAIR_1")
        u_nair["assigned_table_id"] = "T3"
        r8 = validate_plan(base_v1, [], m8, is_baseline=False, audit_trail=[], status="SOLVED")
        _assert_validation_report_schema(self, r8)
        self.assertFalse(r8["is_valid"])
        self.assertTrue(any("AUDIT_COMPLETENESS" in v["message"] for v in r8["hard_violations"]))

    def test_hungarian_symmetry_invariance(self) -> None:
        v1, _ = generate_nri_ballroom_400(seed=42)
        v2 = copy.deepcopy(v1)

        rng = random.Random(99)
        orig_ids = [t["table_id"] for t in v1["tables"]]
        shuffled_ids = list(orig_ids)
        while any(a == b for a, b in zip(orig_ids, shuffled_ids)):
            rng.shuffle(shuffled_ids)
        relabel = dict(zip(orig_ids, shuffled_ids))

        for tbl in v2["tables"]:
            tbl["table_id"] = relabel[tbl["table_id"]]
            tbl["adjacent_ids"] = [relabel[adj] for adj in tbl["adjacent_ids"]]
        for hh in v2["households"]:
            for u in hh["units"]:
                if u["assigned_table_id"] is not None:
                    u["assigned_table_id"] = relabel[u["assigned_table_id"]]

        v1_map = build_guest_to_table_map(v1)
        v2_map = build_guest_to_table_map(v2)

        raw_guests_moved = sum(1 for gid, t1 in v1_map.items() if v2_map.get(gid) != t1)
        aligned_guests_moved, mapping = aligned_move_count(v1_map, v2_map)

        self.assertGreater(raw_guests_moved, 0)
        self.assertEqual(raw_guests_moved, 400)
        self.assertEqual(aligned_guests_moved, 0)
        # All 42 occupied tables must map bijectively back to their relabeled counterparts
        for t_old, t_new in mapping.items():
            self.assertEqual(t_new, relabel[t_old])

    def test_validator_has_no_solver_imports(self) -> None:
        source = VALIDATOR_PATH.read_text(encoding="utf-8")
        tree = ast.parse(source, filename=str(VALIDATOR_PATH))
        forbidden = ("solver", "baseline")
        found: list[str] = []
        for node in ast.walk(tree):
            if isinstance(node, ast.Import):
                for alias in node.names:
                    if any(tok in alias.name.lower() for tok in forbidden):
                        found.append(alias.name)
            elif isinstance(node, ast.ImportFrom):
                mod = node.module or ""
                if any(tok in mod.lower() for tok in forbidden) or any(
                    tok in alias.name.lower() for alias in node.names for tok in forbidden
                ):
                    found.append(mod)
        self.assertEqual(found, [], f"Forbidden solver/baseline imports in validator.py: {found}")

    def test_h1_capacity_catches_lied_seat_equiv(self) -> None:
        # 1 wheelchair + 9 standard guests at a 10-seat table = 11 true seat-equivalents.
        # Even if unit["seat_equiv"] is falsely lowered so stored sum == 10, validator MUST reject.
        guests = {}
        for i in range(1, 11):
            gid = f"GL{i:02d}"
            guests[gid] = {
                "guest_id": gid,
                "name": f"Guest {i}",
                "household_id": "H_WC" if i <= 2 else "H_STD",
                "is_elder": i == 1,
                "is_wheelchair": i == 1,
                "caregiver_id": "GL02" if i == 1 else None,
            }
        state = {
            "event_id": "EVT_LIED_SEAT_EQUIV",
            "version": 1,
            "tables": [
                {
                    "table_id": "T1",
                    "label": "Heated Accessible 1",
                    "zone": ZONE_HEATED,
                    "capacity": 10,
                    "is_accessible": True,
                    "max_wheelchairs": 1,
                    "is_flex_table": False,
                    "adjacent_ids": [],
                }
            ],
            "guests": guests,
            "households": [
                {
                    "household_id": "H_WC",
                    "name": "WC Pair",
                    "is_pinned": False,
                    "is_flex": False,
                    "units": [
                        {
                            "unit_id": "U_WC",
                            "is_atomic": True,
                            "guest_ids": ["GL01", "GL02"],
                            "seat_equiv": 2,  # Lied! True seat_equiv is 3 (2 + 1)
                            "wheelchair_count": 1,
                            "has_elder": True,
                            "assigned_table_id": "T1",
                        }
                    ],
                },
                {
                    "household_id": "H_STD",
                    "name": "Standard Octet",
                    "is_pinned": False,
                    "is_flex": False,
                    "units": [
                        {
                            "unit_id": "U_STD",
                            "is_atomic": False,
                            "guest_ids": [f"GL{i:02d}" for i in range(3, 11)],
                            "seat_equiv": 8,
                            "wheelchair_count": 0,
                            "has_elder": False,
                            "assigned_table_id": "T1",
                        }
                    ],
                },
            ],
            "exclusions": [],
        }
        report = validate_plan(state, [], copy.deepcopy(state))
        _assert_validation_report_schema(self, report)
        self.assertFalse(report["is_valid"])
        self.assertTrue(
            any("H1_CAPACITY" in v["message"] and v["code"] == "H1" for v in report["hard_violations"]),
            f"Expected H1_CAPACITY violation, got: {report['hard_violations']}",
        )

    def test_h1_catches_table_capacity_tamper(self) -> None:
        base_v1 = _load_fixture("venue_v1.json")
        cand_v2 = copy.deepcopy(base_v1)
        # Candidate tampers with T1 capacity (10 -> 20) and stuffs U_BOSE_1 onto T1
        for tbl in cand_v2["tables"]:
            if tbl["table_id"] == "T1":
                tbl["capacity"] = 20
                break
        for hh in cand_v2["households"]:
            for u in hh["units"]:
                if u["unit_id"] == "U_BOSE_1":
                    u["assigned_table_id"] = "T1"
        report = validate_plan(base_v1, [], cand_v2, is_baseline=True)
        _assert_validation_report_schema(self, report)
        self.assertFalse(report["is_valid"])
        self.assertTrue(
            any("H1_TABLE_TAMPER" in v["message"] and v["code"] == "H1" for v in report["hard_violations"]),
            f"Expected H1_TABLE_TAMPER violation, got: {report['hard_violations']}",
        )
        self.assertTrue(
            any("H1_CAPACITY" in v["message"] and v["code"] == "H1" for v in report["hard_violations"]),
            f"Expected H1_CAPACITY violation against expected capacity 10, got: {report['hard_violations']}",
        )

    def test_h1_catches_table_accessible_tamper(self) -> None:
        base_v1 = _load_fixture("venue_v1.json")
        # Unpin H_SHARMA in v1 so only table-accessibility & tamper violations are isolated
        for hh in base_v1["households"]:
            if hh["household_id"] == "H_SHARMA":
                hh["is_pinned"] = False
        cand_v2 = copy.deepcopy(base_v1)
        # Candidate flips T4 (non-accessible) -> is_accessible=True, max_wheelchairs=1 and seats U_SHARMA_1 there
        for tbl in cand_v2["tables"]:
            if tbl["table_id"] == "T4":
                tbl["is_accessible"] = True
                tbl["max_wheelchairs"] = 1
                break
        for hh in cand_v2["households"]:
            for u in hh["units"]:
                if u["unit_id"] == "U_SHARMA_1":
                    u["assigned_table_id"] = "T4"
        report = validate_plan(base_v1, [], cand_v2, is_baseline=True)
        _assert_validation_report_schema(self, report)
        self.assertFalse(report["is_valid"])
        self.assertTrue(
            any("H1_TABLE_TAMPER" in v["message"] and v["code"] == "H1" for v in report["hard_violations"]),
            f"Expected H1_TABLE_TAMPER violation, got: {report['hard_violations']}",
        )
        self.assertTrue(
            any("H2_ACCESSIBLE" in v["message"] and v["code"] == "H2" for v in report["hard_violations"]),
            f"Expected H2_ACCESSIBLE violation against expected non-accessible T4, got: {report['hard_violations']}",
        )


if __name__ == "__main__":
    unittest.main()
