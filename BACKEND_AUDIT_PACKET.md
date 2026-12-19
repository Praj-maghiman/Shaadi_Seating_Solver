# Backend Forensic Audit Packet (`shaadi_seating_planner`)

Generated strictly in read-only forensic extraction mode for external senior architectural review prior to AWS deployment. Zero source, test, fixture, schema, or harness files were modified.

---

## 1. Repo Snapshot & File Sizes

### `git status --short` (before creating `BACKEND_AUDIT_PACKET.md`)

```text
(clean working tree — empty output)
```

### `git log --oneline -n 10`

```text
66e6e82 slice-4: 2D hall grid, diff toggle, audit cards, usher sheet, blocker panel
4ee5a8d slice-3: baseline, pipeline, presets, and 3-seed benchmark (20/20 gate pass)
7928b1e slice-2: strict H1 validator and L0-L4 quiet repair solver
739ee0d slice-0: repo harness and frozen contract
```

### Exact Line Counts (`engine/`, `tests/`, `tools/`, `contract/`)

Source and contract files (excluding `__pycache__/*.pyc`):

```text
     1 engine/__init__.py
   431 engine/baseline.py
   193 engine/changesheet.py
   124 engine/hungarian.py
   195 engine/model.py
    88 engine/pipeline.py
    30 engine/presets.py
  1634 engine/solver.py
   193 engine/templates.py
   433 engine/validator.py
   975 engine/venue_gen.py
     1 tests/__init__.py
   172 tests/benchmark_results.json
   370 tests/test_bench.py
   466 tests/test_solver.py
   398 tests/test_validator.py
   198 tools/check_contract.py
    91 tools/gate.py
   212 tools/invoke_local.py
    57 contract/fixtures/change_late_rsvp.json
    73 contract/fixtures/result_blocker.json
   485 contract/fixtures/result_v2.json
   304 contract/fixtures/venue_v1.json
   510 contract/schema.json
```

### Stdlib-Only AST Import Check Across `engine/*.py`

Raw output of AST traversal inspecting every `Import` and `ImportFrom` node across `engine/*.py`:

```text
engine/__init__.py []
engine/baseline.py ['from 0.__future__', 'random', 'time', 'from 0.typing', 'from 0.engine.model']
engine/changesheet.py ['from 0.__future__', 'from 0.typing', 'from 0.engine.model']
engine/hungarian.py ['from 0.__future__', 'from 0.typing']
engine/model.py ['from 0.__future__', 'copy', 'from 0.typing']
engine/pipeline.py ['from 0.__future__', 'time', 'uuid', 'from 0.typing', 'from 0.engine.baseline', 'from 0.engine.solver', 'from 0.engine.validator']
engine/presets.py ['from 0.__future__', 'from 0.typing', 'from 0.engine.venue_gen']
engine/solver.py ['from 0.__future__', 'copy', 'heapq', 'itertools', 'time', 'from 0.typing', 'from 0.engine.changesheet', 'from 0.engine.model', 'from 0.engine.templates']
engine/templates.py ['from 0.__future__', 'from 0.typing', 'from 0.engine.model']
engine/validator.py ['from 0.__future__', 'from 0.typing', 'from 0.engine.hungarian', 'from 0.engine.model']
engine/venue_gen.py ['from 0.__future__', 'random', 'from 0.typing', 'from 0.engine.model']
```

Confirmed: **100% Python stdlib** (`__future__`, `copy`, `heapq`, `itertools`, `random`, `time`, `typing`, `uuid`) plus internal `engine.*` imports. Zero third-party dependencies.

---

## 2. Architecture & Data Contract Summary

### Summary of `contract/schema.json` (JSON Schema Draft 2020-12)

Root schema allows `oneOf`: `VenueState | DisruptionRequest | RepairResponse` (all objects use `"additionalProperties": false` unless keyed map):

1. **`VenueState`**:
   - Required: `event_id` (non-empty string), `version` (int >= 1), `tables` (array of `Table`, minItems 1), `guests` (map `guest_id -> Guest`), `households` (array of `Household`), `exclusions` (array of `Exclusion`).
   - Supporting defs:
     - `Zone`: `"HEATED" | "MAIN_HALL" | "ENTRANCE_DRAUGHTY"`.
     - `Table`: `table_id`, `label`, `zone` (`Zone`), `capacity` (int >= 1), `is_accessible` (bool), `max_wheelchairs` (int >= 0), `is_flex_table` (bool), `adjacent_ids` (`string[]`).
     - `Guest`: `guest_id`, `name`, `household_id`, `is_elder` (bool), `is_wheelchair` (bool), `caregiver_id` (`string | null`).
     - `Unit`: `unit_id`, `is_atomic` (bool), `guest_ids` (`string[]`, minItems 1), `seat_equiv` (int >= 1), `wheelchair_count` (int >= 0), `has_elder` (bool), `assigned_table_id` (`string | null`).
     - `Household`: `household_id`, `name`, `is_pinned` (bool), `is_flex` (bool), `units` (`Unit[]`, minItems 1).
     - `Exclusion`: `guest_a`, `guest_b`, `label`.

2. **`DisruptionRequest`**:
   - Required: `event_id`, `base_version` (int >= 1), `scenario_label`, `disruptions` (`Disruption[]`, minItems 1), `overrides` (`Overrides`).
   - `Disruption` (`oneOf`):
     - `ADD_HOUSEHOLD`: `{type, household: Household, guests: {guest_id -> Guest}}`
     - `ADD_EXCLUSION`: `{type, exclusion: Exclusion}`
     - `DOWNGRADE_TABLE_ZONE`: `{type, table_id, new_zone: Zone}`
     - `CANCEL_HOUSEHOLD`: `{type, household_id}`
   - `Overrides`: `{allow_main_hall_elder: bool, allow_unpin_non_elder: bool, activate_flex_accessible: bool}`.

3. **`RepairResponse`**:
   - Required: `event_id`, `version` (int >= 1), `status` (`"SOLVED" | "UNSOLVABLE"`), `quiet_repair` (`QuietRepairResult`), `full_resolve_baseline` (`BaselineResult | null`), `aws_meta` (`AwsMeta`).
   - `QuietRepairResult`: `{state: VenueState | null, validation: ValidationReport, audit_trail: AuditCard[], usher_change_sheet: UsherChangeRow[], blocker_diagnostics: BlockerDiagnostics | null}`.
   - `BaselineResult`: `{state: VenueState | null, validation: ValidationReport}`.
   - `AwsMeta`: `{request_id, duration_ms (>= 0), dynamodb_version (>= 0), execution_mode: "LOCAL_STUB" | "LOCAL_SOLVER" | "AWS_LAMBDA"}`.

4. **`ValidationReport`**:
   - Required: `is_valid` (bool), `hard_violations` (`HardViolation[]` where `code` in `H1..H6`, `message`, `entity_ids`), `soft_metrics` (`SoftMetrics`: `moved_guests`, `moved_units`, `disrupted_households`, `flex_seats_used`, `elder_warm_satisfaction` in `[0.0, 1.0]`), `summary` (string).

5. **`AuditCard`**:
   - Required: `card_id`, `template_id` (`TPL_RELOCATE_NON_ELDER | TPL_SEAT_NEW_UNIT | TPL_SPLIT_FEUD_PAIR | TPL_ACTIVATE_FLEX | TPL_CANCEL_HOUSEHOLD`), `title`, `summary`, `reason_code`, `affected_unit_ids` (`string[]`, minItems 1), `from_table_id` (`string | null`), `to_table_id` (`string | null`), `guest_delta` (int).

6. **`BlockerDiagnostics`**:
   - Required: `reason_summary`, `blocking_constraints` (`BlockingConstraint[]` >= 1: `{code: H1..H6, description, deficit_seats, deficit_wheelchair_slots, affected_table_ids}`), `override_previews` (`OverridePreview[]` >= 1: `{override_key, label, description, predicted_status: "SOLVED" | "UNSOLVABLE", estimated_moved_guests, tradeoff_summary}`).

### Exact Dependency Graph Between `engine/*.py`

```text
engine/model.py          <-- leaf (stdlib: copy, typing)
engine/hungarian.py      <-- leaf (stdlib: typing)
engine/templates.py      --> engine.model
engine/changesheet.py    --> engine.model
engine/venue_gen.py      --> engine.model
engine/presets.py        --> engine.venue_gen
engine/baseline.py       --> engine.model
engine/validator.py      --> engine.hungarian, engine.model   [ISOLATED: zero imports from solver or baseline]
engine/solver.py         --> engine.changesheet, engine.model, engine.templates
engine/pipeline.py       --> engine.baseline, engine.solver, engine.validator
```

`validator.py` isolation is strictly enforced both structurally (depends only on `hungarian` and `model`) and via AST gate check in `tools/gate.py` + `tests/test_validator.py`.

---

## 3. Verbatim Core Logic Excerpts

### A. `engine/validator.py` (Full File: Lines 1–433)

```python
"""Independent H1-H6, guest conservation, and audit validator.

ISOLATION RULE: This module MUST NEVER import anything from ``solver`` or ``baseline``.
"""

from __future__ import annotations

from typing import Any

from engine.hungarian import aligned_move_count
from engine.model import (
    DEFAULT_OVERRIDES,
    DISRUPTION_CANCEL_HOUSEHOLD,
    ZONE_ENTRANCE_DRAUGHTY,
    ZONE_HEATED,
    apply_disruptions_metadata,
    build_guest_to_table_map,
)


def _extract_overrides(
    disruptions: list[dict[str, Any]] | dict[str, Any] | None,
    overrides: dict[str, bool] | None,
) -> dict[str, bool]:
    merged = dict(DEFAULT_OVERRIDES)
    if isinstance(disruptions, dict) and isinstance(disruptions.get("overrides"), dict):
        for key, val in disruptions["overrides"].items():
            merged[key] = bool(val)
    if isinstance(overrides, dict):
        for key, val in overrides.items():
            merged[key] = bool(val)
    return merged


def _cancelled_household_ids(disruptions: list[dict[str, Any]] | dict[str, Any] | None) -> set[str]:
    if disruptions is None:
        return set()
    items = disruptions.get("disruptions", []) if isinstance(disruptions, dict) else disruptions
    return {
        item["household_id"]
        for item in items
        if isinstance(item, dict) and item.get("type") == DISRUPTION_CANCEL_HOUSEHOLD
    }


def _build_unit_guest_index(state: dict[str, Any]) -> dict[str, set[str]]:
    index: dict[str, set[str]] = {}
    for hh in state.get("households", []):
        for unit in hh.get("units", []):
            index[unit["unit_id"]] = set(unit.get("guest_ids", []))
    return index


def validate_plan(
    v1_state: dict[str, Any],
    disruptions: list[dict[str, Any]] | dict[str, Any] | None,
    v2_state: dict[str, Any] | None,
    is_baseline: bool = False,
    overrides: dict[str, bool] | None = None,
    audit_trail: list[dict[str, Any]] | None = None,
    status: str = "SOLVED",
) -> dict[str, Any]:
    """Independently validate a candidate ``v2_state`` against ``(v1_state, disruptions)``.

    Returns a dict conforming strictly to ``ValidationReport`` in ``contract/schema.json``.
    """
    eff_overrides = _extract_overrides(disruptions, overrides)
    expected_state = apply_disruptions_metadata(v1_state, disruptions)
    expected_tables = {t["table_id"]: t for t in expected_state.get("tables", [])}
    expected_guests = expected_state.get("guests", {})
    expected_exclusions = expected_state.get("exclusions", [])

    # Support passing a QuietRepairResult wrapper dict directly.
    actual_v2 = v2_state
    eff_audit_trail = audit_trail
    if isinstance(v2_state, dict) and "state" in v2_state and "tables" not in v2_state:
        actual_v2 = v2_state.get("state")
        if eff_audit_trail is None:
            eff_audit_trail = v2_state.get("audit_trail", [])
    if eff_audit_trail is None:
        eff_audit_trail = []

    violations: list[dict[str, Any]] = []

    if actual_v2 is None:
        violations.append(
            {
                "code": "H1",
                "message": "[GUEST_CONSERVATION] Candidate v2_state is null; no valid seating plan provided.",
                "entity_ids": [expected_state.get("event_id", "UNKNOWN")],
            }
        )
        return {
            "is_valid": False,
            "hard_violations": violations,
            "soft_metrics": {
                "moved_guests": 0,
                "moved_units": 0,
                "disrupted_households": 0,
                "flex_seats_used": 0,
                "elder_warm_satisfaction": 0.0,
            },
            "summary": "Invalid plan: candidate v2_state is null (1 hard violation).",
        }

    v2_tables = {t["table_id"]: t for t in actual_v2.get("tables", [])}
    v2_guests = actual_v2.get("guests", {})

    # 1. GUEST_CONSERVATION & structural integrity
    if set(v2_tables.keys()) != set(expected_tables.keys()):
        missing_t = sorted(set(expected_tables.keys()) - set(v2_tables.keys()))
        extra_t = sorted(set(v2_tables.keys()) - set(expected_tables.keys()))
        violations.append(
            {
                "code": "H1",
                "message": f"[GUEST_CONSERVATION] Table set mismatch (missing={missing_t}, extra={extra_t}).",
                "entity_ids": missing_t + extra_t,
            }
        )
    else:
        for tid, exp_t in expected_tables.items():
            if v2_tables[tid].get("zone") != exp_t.get("zone"):
                violations.append(
                    {
                        "code": "H3",
                        "message": f"[GUEST_CONSERVATION] Table {tid} zone tampered ({v2_tables[tid].get('zone')} != {exp_t.get('zone')}).",
                        "entity_ids": [tid],
                    }
                )

    unit_guest_counts: dict[str, int] = {}
    unassigned_guests: list[str] = []
    invalid_table_refs: list[str] = []
    v2_guest_to_table: dict[str, str | None] = {}

    for hh in actual_v2.get("households", []):
        for unit in hh.get("units", []):
            tid = unit.get("assigned_table_id")
            for gid in unit.get("guest_ids", []):
                unit_guest_counts[gid] = unit_guest_counts.get(gid, 0) + 1
                v2_guest_to_table[gid] = tid
                if tid is None:
                    unassigned_guests.append(gid)
                elif tid not in v2_tables:
                    invalid_table_refs.append(gid)

    duplicate_guests = sorted(gid for gid, cnt in unit_guest_counts.items() if cnt > 1)
    if duplicate_guests:
        violations.append(
            {
                "code": "H1",
                "message": f"[GUEST_CONSERVATION] Duplicate guest assignments in v2 units: {duplicate_guests}.",
                "entity_ids": duplicate_guests,
            }
        )

    expected_guest_ids = set(expected_guests.keys())
    v2_dict_guest_ids = set(v2_guests.keys())
    v2_unit_guest_ids = set(unit_guest_counts.keys())

    if v2_dict_guest_ids != expected_guest_ids or v2_unit_guest_ids != expected_guest_ids:
        missing = sorted((expected_guest_ids - v2_unit_guest_ids) | (expected_guest_ids - v2_dict_guest_ids))
        extra = sorted((v2_unit_guest_ids - expected_guest_ids) | (v2_dict_guest_ids - expected_guest_ids))
        violations.append(
            {
                "code": "H1",
                "message": f"[GUEST_CONSERVATION] Active guest set mismatch (missing={missing}, extra={extra}).",
                "entity_ids": missing + extra,
            }
        )

    if unassigned_guests:
        violations.append(
            {
                "code": "H1",
                "message": f"[GUEST_CONSERVATION] Unassigned active guests in v2: {sorted(unassigned_guests)}.",
                "entity_ids": sorted(unassigned_guests),
            }
        )

    if invalid_table_refs:
        violations.append(
            {
                "code": "H1",
                "message": f"[GUEST_CONSERVATION] Guests assigned to unknown table IDs: {sorted(invalid_table_refs)}.",
                "entity_ids": sorted(invalid_table_refs),
            }
        )

    # Accumulate per-table loads independently from guest is_wheelchair flags (never trust unit.seat_equiv).
    table_seat_equiv: dict[str, int] = {tid: 0 for tid in v2_tables}
    table_wheelchairs: dict[str, int] = {tid: 0 for tid in v2_tables}
    flex_seats_used = 0

    for hh in actual_v2.get("households", []):
        for unit in hh.get("units", []):
            tid = unit.get("assigned_table_id")
            gids = unit.get("guest_ids", [])
            computed_unit_seats = 0
            for gid in gids:
                gobj = expected_guests.get(gid) or v2_guests.get(gid) or {}
                is_wc = bool(gobj.get("is_wheelchair", False))
                computed_unit_seats += 2 if is_wc else 1

            stored_seat_equiv = unit.get("seat_equiv")
            if stored_seat_equiv != computed_unit_seats:
                entity_ids = [str(unit.get("unit_id", "UNKNOWN"))]
                if tid is not None:
                    entity_ids.append(str(tid))
                violations.append(
                    {
                        "code": "H1",
                        "message": (
                            f"[H1_CAPACITY] Unit {unit.get('unit_id')} stored seat_equiv {stored_seat_equiv} "
                            f"does not match true wheelchair-weighted seats {computed_unit_seats}."
                        ),
                        "entity_ids": entity_ids,
                    }
                )

            if tid is None or tid not in v2_tables:
                continue
            table_seat_equiv[tid] += computed_unit_seats
            if v2_tables[tid].get("is_flex_table"):
                flex_seats_used += computed_unit_seats
            for gid in gids:
                gobj = expected_guests.get(gid) or v2_guests.get(gid) or {}
                if gobj.get("is_wheelchair"):
                    table_wheelchairs[tid] += 1

    allow_flex_acc = bool(eff_overrides.get("activate_flex_accessible", False))

    # 2. H1_CAPACITY & H1_WHEELCHAIR_CAP
    for tid, table in v2_tables.items():
        cap = int(table["capacity"])
        load = table_seat_equiv[tid]
        if load > cap:
            violations.append(
                {
                    "code": "H1",
                    "message": f"[H1_CAPACITY] Table {tid} seat load {load} exceeds capacity {cap}.",
                    "entity_ids": [tid],
                }
            )
        eff_max_wc = max(int(table["max_wheelchairs"]), 1) if (allow_flex_acc and table.get("is_flex_table")) else int(table["max_wheelchairs"])
        wc_count = table_wheelchairs[tid]
        if wc_count > eff_max_wc:
            violations.append(
                {
                    "code": "H1",
                    "message": f"[H1_WHEELCHAIR_CAP] Table {tid} has {wc_count} wheelchair guests, exceeding max_wheelchairs {eff_max_wc}.",
                    "entity_ids": [tid],
                }
            )

    # 3. H2_ACCESSIBLE & H3_ELDER_DRAUGHT
    total_elders = 0
    warm_elders = 0
    for gid in sorted(expected_guest_ids):
        gobj = expected_guests[gid]
        tid = v2_guest_to_table.get(gid)
        if tid is None or tid not in v2_tables:
            if gobj.get("is_elder"):
                total_elders += 1
            continue
        table = v2_tables[tid]
        eff_accessible = bool(table.get("is_accessible")) or (allow_flex_acc and bool(table.get("is_flex_table")))
        if gobj.get("is_wheelchair") and not eff_accessible:
            violations.append(
                {
                    "code": "H2",
                    "message": f"[H2_ACCESSIBLE] Wheelchair guest {gid} seated at non-accessible table {tid}.",
                    "entity_ids": [gid, tid],
                }
            )
        if gobj.get("is_elder"):
            total_elders += 1
            if table.get("zone") == ZONE_HEATED:
                warm_elders += 1
            if table.get("zone") == ZONE_ENTRANCE_DRAUGHTY:
                violations.append(
                    {
                        "code": "H3",
                        "message": f"[H3_ELDER_DRAUGHT] Elder guest {gid} seated at draughty table {tid} (ENTRANCE_DRAUGHTY).",
                        "entity_ids": [gid, tid],
                    }
                )

    # 4. H4_EXCLUSION
    for excl in expected_exclusions:
        ga = excl["guest_a"]
        gb = excl["guest_b"]
        ta = v2_guest_to_table.get(ga)
        tb = v2_guest_to_table.get(gb)
        if ta is not None and ta == tb:
            violations.append(
                {
                    "code": "H4",
                    "message": f"[H4_EXCLUSION] Excluded guests {ga} and {gb} share table {ta}.",
                    "entity_ids": [ga, gb, ta],
                }
            )

    # 5. H5_CAREGIVER
    for gid in sorted(expected_guest_ids):
        gobj = expected_guests[gid]
        cid = gobj.get("caregiver_id")
        if cid:
            tg = v2_guest_to_table.get(gid)
            tc = v2_guest_to_table.get(cid)
            if tg is None or tc is None or tg != tc:
                violations.append(
                    {
                        "code": "H5",
                        "message": f"[H5_CAREGIVER] Guest {gid} (table {tg}) separated from caregiver {cid} (table {tc}).",
                        "entity_ids": [gid, cid],
                    }
                )

    # 6. H6_PINNED
    v1_guest_to_table = build_guest_to_table_map(v1_state)
    cancelled_hids = _cancelled_household_ids(disruptions)
    allow_unpin_non_elder = bool(eff_overrides.get("allow_unpin_non_elder", False))

    for hh in v1_state.get("households", []):
        hid = hh["household_id"]
        if hid in cancelled_hids or not hh.get("is_pinned", False):
            continue
        hh_guest_ids = [gid for u in hh.get("units", []) for gid in u.get("guest_ids", [])]
        has_elder_or_wc = any(
            expected_guests.get(gid, {}).get("is_elder", False)
            or expected_guests.get(gid, {}).get("is_wheelchair", False)
            for gid in hh_guest_ids
        )
        if allow_unpin_non_elder and not has_elder_or_wc:
            continue
        moved_pinned = [
            gid
            for gid in hh_guest_ids
            if v1_guest_to_table.get(gid) != v2_guest_to_table.get(gid)
        ]
        if moved_pinned:
            violations.append(
                {
                    "code": "H6",
                    "message": f"[H6_PINNED] Pinned VIP household {hid} moved from original v1 table assignment.",
                    "entity_ids": [hid] + moved_pinned,
                }
            )

    # Soft metrics across guests active in both v1 and v2
    if is_baseline:
        _, best_mapping = aligned_move_count(v1_guest_to_table, v2_guest_to_table)
        moved_guest_ids = {
            gid
            for gid, t1 in v1_guest_to_table.items()
            if t1 is not None and gid in v2_guest_to_table and best_mapping.get(t1) != v2_guest_to_table[gid]
        }
    else:
        moved_guest_ids = {
            gid
            for gid, t1 in v1_guest_to_table.items()
            if t1 is not None and gid in v2_guest_to_table and v2_guest_to_table[gid] != t1
        }

    moved_units = 0
    disrupted_households = 0
    for hh in v1_state.get("households", []):
        if hh["household_id"] in cancelled_hids:
            continue
        hh_disrupted = False
        for unit in hh.get("units", []):
            if any(gid in moved_guest_ids for gid in unit.get("guest_ids", [])):
                moved_units += 1
                hh_disrupted = True
        if hh_disrupted:
            disrupted_households += 1

    # 7. AUDIT_COMPLETENESS
    if not is_baseline and status == "SOLVED":
        v1_unit_guests = _build_unit_guest_index(v1_state)
        v2_unit_guests = _build_unit_guest_index(actual_v2)

        covered_transitions: set[tuple[str, str | None, str | None]] = set()
        for card in eff_audit_trail:
            c_from = card.get("from_table_id")
            c_to = card.get("to_table_id")
            for uid in card.get("affected_unit_ids", []):
                covered_gids = v2_unit_guests.get(uid) or v1_unit_guests.get(uid) or set()
                for gid in covered_gids:
                    covered_transitions.add((gid, c_from, c_to))

        unaudited_guests = sorted(
            gid
            for gid in moved_guest_ids
            if (gid, v1_guest_to_table.get(gid), v2_guest_to_table.get(gid)) not in covered_transitions
        )
        if unaudited_guests:
            violations.append(
                {
                    "code": "H6",
                    "message": (
                        f"[AUDIT_COMPLETENESS] Moved v1 guests missing matching audit_trail card: "
                        f"{unaudited_guests}."
                    ),
                    "entity_ids": unaudited_guests,
                }
            )

    elder_warm_sat = round(warm_elders / total_elders, 4) if total_elders > 0 else 1.0
    is_valid = len(violations) == 0

    if is_valid:
        summary = (
            f"Valid repair: 0 H1-H6 violations; {len(moved_guest_ids)} existing guests moved "
            f"({moved_units} unit(s))."
        )
    else:
        codes = ", ".join(sorted({v["code"] for v in violations}))
        summary = f"Invalid plan: {len(violations)} violation(s) ({codes})."

    return {
        "is_valid": is_valid,
        "hard_violations": violations,
        "soft_metrics": {
            "moved_guests": len(moved_guest_ids),
            "moved_units": moved_units,
            "disrupted_households": disrupted_households,
            "flex_seats_used": flex_seats_used,
            "elder_warm_satisfaction": elder_warm_sat,
        },
        "summary": summary,
    }
```

### B. `engine/hungarian.py` (Full File: Lines 1–124)

```python
"""Pure-Python O(n^3) Kuhn-Munkres (Hungarian) table-label aligner."""

from __future__ import annotations

from typing import Mapping


def max_weight_bipartite_matching(weights: list[list[int]]) -> list[tuple[int, int]]:
    """Solve maximum-weight bipartite matching on an ``n x m`` integer matrix.

    Uses the standard O(N^3) Kuhn-Munkres potential algorithm on a square-padded
    minimization transform ``cost[i][j] = max_w - weights[i][j]``.

    Returns a list of ``(row_idx, col_idx)`` pairs for ``0 <= row_idx < n``
    where ``col_idx < m``.
    """
    n_rows = len(weights)
    if n_rows == 0:
        return []
    n_cols = len(weights[0])
    if n_cols == 0:
        return []

    n = max(n_rows, n_cols)
    max_w = max((w for row in weights for w in row), default=0)

    # 1-indexed cost matrix of size (n + 1) x (n + 1)
    cost: list[list[int]] = [[max_w] * (n + 1) for _ in range(n + 1)]
    for i in range(n_rows):
        for j in range(n_cols):
            cost[i + 1][j + 1] = max_w - weights[i][j]

    u = [0] * (n + 1)
    v = [0] * (n + 1)
    p = [0] * (n + 1)
    way = [0] * (n + 1)

    inf = 10**18
    for i in range(1, n + 1):
        p[0] = i
        j0 = 0
        minv = [inf] * (n + 1)
        used = [False] * (n + 1)
        while True:
            used[j0] = True
            i0 = p[j0]
            delta = inf
            j1 = 0
            for j in range(1, n + 1):
                if not used[j]:
                    cur = cost[i0][j] - u[i0] - v[j]
                    if cur < minv[j]:
                        minv[j] = cur
                        way[j] = j0
                    if minv[j] < delta:
                        delta = minv[j]
                        j1 = j
            for j in range(n + 1):
                if used[j]:
                    u[p[j]] += delta
                    v[j] -= delta
                else:
                    minv[j] -= delta
            j0 = j1
            if p[j0] == 0:
                break
        while True:
            j1 = way[j0]
            p[j0] = p[j1]
            j0 = j1
            if j0 == 0:
                break

    row_to_col = [-1] * (n + 1)
    for j in range(1, n + 1):
        if p[j] != 0:
            row_to_col[p[j]] = j

    result: list[tuple[int, int]] = []
    for i in range(1, n_rows + 1):
        j = row_to_col[i]
        if 1 <= j <= n_cols:
            result.append((i - 1, j - 1))
    return result


def aligned_move_count(
    v1_guest_to_table: Mapping[str, str | None],
    v2_guest_to_table: Mapping[str, str | None],
) -> tuple[int, dict[str, str]]:
    """Compute minimum guest moves between ``v1`` and ``v2`` modulo table-ID relabeling.

    Considers only guests active (and seated) in BOTH ``v1`` and ``v2``. Builds the
    table-overlap integer matrix between ``v1`` table IDs and ``v2`` table IDs,
    maximizes overlap with Kuhn-Munkres, and returns:
        ``(total_shared_guests - max_overlap, best_mapping)``
    where ``best_mapping`` maps ``{v1_table_id: v2_table_id}``.
    """
    shared_guests = [
        gid
        for gid, t1 in v1_guest_to_table.items()
        if t1 is not None and v2_guest_to_table.get(gid) is not None
    ]
    if not shared_guests:
        return 0, {}

    v1_tables = sorted({v1_guest_to_table[gid] for gid in shared_guests if v1_guest_to_table[gid] is not None})
    v2_tables = sorted({v2_guest_to_table[gid] for gid in shared_guests if v2_guest_to_table[gid] is not None})

    v1_idx = {tid: idx for idx, tid in enumerate(v1_tables)}
    v2_idx = {tid: idx for idx, tid in enumerate(v2_tables)}

    weights: list[list[int]] = [[0] * len(v2_tables) for _ in range(len(v1_tables))]
    for gid in shared_guests:
        t1 = v1_guest_to_table[gid]
        t2 = v2_guest_to_table[gid]
        if t1 is not None and t2 is not None:
            weights[v1_idx[t1]][v2_idx[t2]] += 1

    pairs = max_weight_bipartite_matching(weights)
    max_overlap = sum(weights[r][c] for r, c in pairs)
    best_mapping = {v1_tables[r]: v2_tables[c] for r, c in pairs}
    moved = len(shared_guests) - max_overlap
    return moved, best_mapping
```

### C. `engine/baseline.py` (`solve_quality_baseline` L59–L361 & `naive_manual_repair` L364–L431)

```python
# Lines 59-431 of engine/baseline.py
def solve_quality_baseline(
    v1_state: dict[str, Any],
    disruption_request: dict[str, Any] | list[dict[str, Any]] | None,
    seed: int = 42,
    overrides: dict[str, bool] | None = None,
) -> dict[str, Any]:
    """Full hall re-solve from scratch optimizing strictly for seating quality (move_weight = 0).

    Keeps ONLY ``is_pinned`` VIP anchors locked (unless ``allow_unpin_non_elder`` unlocks a
    non-elder/non-wheelchair VIP household), clears all other table assignments, and re-seats
    the venue hardest-first using deterministic seeded tie-breaking and a local swap fallback.
    """
    t0 = time.perf_counter()
    rng = random.Random(seed)
    eff_overrides = _merge_overrides(disruption_request, overrides)

    state = apply_disruptions_metadata(v1_state, disruption_request)
    state["version"] = int(v1_state.get("version", 1)) + 1
    _normalize_units(state)

    guests: dict[str, dict[str, Any]] = state.get("guests", {})
    tables: list[dict[str, Any]] = state.get("tables", [])
    table_map: dict[str, dict[str, Any]] = {t["table_id"]: t for t in tables}

    # Identify pinned households locked by H6_PINNED in v1_state
    v1_guests = v1_state.get("guests", {})
    locked_v1_hids: set[str] = set()
    allow_unpin_non_elder = bool(eff_overrides.get(OVERRIDE_ALLOW_UNPIN_NON_ELDER, False))
    for hh in v1_state.get("households", []):
        if not hh.get("is_pinned", False):
            continue
        has_eld_or_wc = any(
            v1_guests.get(gid, {}).get("is_elder", False)
            or v1_guests.get(gid, {}).get("is_wheelchair", False)
            for u in hh.get("units", [])
            for gid in u.get("guest_ids", [])
        )
        if allow_unpin_non_elder and not has_eld_or_wc:
            continue
        locked_v1_hids.add(hh["household_id"])

    # Clear all non-pinned table assignments
    unit_map: dict[str, dict[str, Any]] = {}
    unit_to_hh: dict[str, dict[str, Any]] = {}
    pinned_unit_ids: set[str] = set()
    unplaced_households: list[dict[str, Any]] = []

    for hh in state.get("households", []):
        hid = hh["household_id"]
        is_locked_hh = hid in locked_v1_hids
        has_unplaced = False
        for u in hh.get("units", []):
            unit_map[u["unit_id"]] = u
            unit_to_hh[u["unit_id"]] = hh
            if is_locked_hh and u.get("assigned_table_id") is not None:
                pinned_unit_ids.add(u["unit_id"])
            else:
                u["assigned_table_id"] = None
                has_unplaced = True
        if has_unplaced:
            unplaced_households.append(hh)

    # Build exclusion and caregiver lookup structures
    excl_adj: dict[str, set[str]] = {}
    for excl in state.get("exclusions", []):
        ga, gb = excl["guest_a"], excl["guest_b"]
        excl_adj.setdefault(ga, set()).add(gb)
        excl_adj.setdefault(gb, set()).add(ga)

    caregiver_deps: dict[str, set[str]] = {}
    for gid, gobj in guests.items():
        cid = gobj.get("caregiver_id")
        if cid:
            caregiver_deps.setdefault(cid, set()).add(gid)

    allow_flex_acc = bool(eff_overrides.get(OVERRIDE_ACTIVATE_FLEX_ACCESSIBLE, False))

    def eff_accessible(tid: str) -> bool:
        t = table_map[tid]
        return bool(t.get("is_accessible")) or (allow_flex_acc and bool(t.get("is_flex_table")))

    def eff_max_wc(tid: str) -> int:
        t = table_map[tid]
        base = int(t.get("max_wheelchairs", 0))
        return max(base, 1) if (allow_flex_acc and t.get("is_flex_table")) else base

    # Incremental table state
    t_seats: dict[str, int] = {tid: 0 for tid in table_map}
    t_wc: dict[str, int] = {tid: 0 for tid in table_map}
    t_gids: dict[str, set[str]] = {tid: set() for tid in table_map}
    t_uids: dict[str, list[str]] = {tid: [] for tid in table_map}

    def place_unit(u: dict[str, Any], tid: str) -> None:
        uid = u["unit_id"]
        old = u.get("assigned_table_id")
        if old is not None and old in table_map:
            t_seats[old] -= int(u["seat_equiv"])
            t_wc[old] -= int(u["wheelchair_count"])
            t_gids[old].difference_update(u["guest_ids"])
            if uid in t_uids[old]:
                t_uids[old].remove(uid)
        u["assigned_table_id"] = tid
        if tid in table_map:
            t_seats[tid] += int(u["seat_equiv"])
            t_wc[tid] += int(u["wheelchair_count"])
            t_gids[tid].update(u["guest_ids"])
            t_uids[tid].append(uid)

    for uid in pinned_unit_ids:
        u = unit_map[uid]
        tid = u["assigned_table_id"]
        if tid in table_map:
            t_seats[tid] += int(u["seat_equiv"])
            t_wc[tid] += int(u["wheelchair_count"])
            t_gids[tid].update(u["guest_ids"])
            t_uids[tid].append(uid)

    def can_fit_units(units: list[dict[str, Any]], tid: str, ignore_uids: set[str] | None = None) -> bool:
        t = table_map[tid]
        tot_s = sum(int(u["seat_equiv"]) for u in units)
        tot_w = sum(int(u["wheelchair_count"]) for u in units)
        any_eld = any(bool(u["has_elder"]) for u in units)
        g_list = [gid for u in units for gid in u["guest_ids"]]
        g_set = set(g_list)

        if tot_w > 0 and not eff_accessible(tid):
            return False
        if any_eld and t["zone"] == ZONE_ENTRANCE_DRAUGHTY:
            return False

        cur_s = t_seats[tid]
        cur_w = t_wc[tid]
        occ_g = set(t_gids[tid])
        if ignore_uids:
            for ig in ignore_uids:
                igu = unit_map[ig]
                if igu.get("assigned_table_id") == tid:
                    cur_s -= int(igu["seat_equiv"])
                    cur_w -= int(igu["wheelchair_count"])
                    occ_g.difference_update(igu["guest_ids"])

        if cur_s + tot_s > int(t["capacity"]) or cur_w + tot_w > eff_max_wc(tid):
            return False

        for gid in g_list:
            ex = excl_adj.get(gid)
            if ex and (ex & g_set or ex & occ_g):
                return False
            cid = guests.get(gid, {}).get("caregiver_id")
            if cid and cid not in g_set and cid not in occ_g:
                # Only allow if caregiver is also unplaced and not in another unit placed elsewhere
                cg_placed = any(
                    cid in unit_map[ou]["guest_ids"] and unit_map[ou].get("assigned_table_id") not in (None, tid)
                    for ou in unit_map
                )
                if cg_placed:
                    return False
        return True

    def score_table(units: list[dict[str, Any]], tid: str, hh: dict[str, Any]) -> float:
        t = table_map[tid]
        tot_s = sum(int(u["seat_equiv"]) for u in units)
        tot_w = sum(int(u["wheelchair_count"]) for u in units)
        any_eld = any(bool(u["has_elder"]) for u in units)
        unit_ids_set = {u["unit_id"] for u in units}

        score = 0.0
        # Avoid untouched flex tables unless required
        if t.get("is_flex_table") and not t_uids[tid]:
            score += 500.0
        elif t.get("is_flex_table"):
            score += 200.0

        if any_eld:
            if t["zone"] != ZONE_HEATED:
                score += 80.0
        else:
            if t["zone"] == ZONE_MAIN_HALL:
                score += 0.0
            elif t["zone"] == ZONE_ENTRANCE_DRAUGHTY:
                score += 1.0
            else:
                score += 2.0

        if tot_w == 0 and eff_accessible(tid):
            score += 5.0

        # Family cohesion bonus
        sib_tids = {
            su.get("assigned_table_id")
            for su in hh.get("units", [])
            if su["unit_id"] not in unit_ids_set and su.get("assigned_table_id") is not None
        }
        if tid in sib_tids:
            score -= 200.0
        elif sib_tids & set(t.get("adjacent_ids", [])):
            score -= 30.0

        # Best-fit packing reduces fragmentation + deterministic seeded tie-breaker
        rem_after = int(t["capacity"]) - (t_seats[tid] + tot_s)
        score += 0.1 * rem_after
        score += rng.random() * 0.01
        return score

    # Sort households hardest-first with deterministic seeded tie-breaking
    def hh_sort_key(hh: dict[str, Any]) -> tuple[int, int, int, float]:
        unplaced = [u for u in hh.get("units", []) if u.get("assigned_table_id") is None]
        has_wc = any(u["wheelchair_count"] > 0 for u in unplaced)
        has_eld = any(u["has_elder"] for u in unplaced)
        tot_s = sum(int(u["seat_equiv"]) for u in unplaced)
        return (0 if has_wc else 1, 0 if has_eld else 1, -tot_s, rng.random())

    unplaced_households.sort(key=hh_sort_key)

    still_unplaced: list[dict[str, Any]] = []

    for hh in unplaced_households:
        hh_unplaced = [u for u in hh.get("units", []) if u.get("assigned_table_id") is None]
        if not hh_unplaced:
            continue
        if len(hh_unplaced) > 1:
            best_tid: str | None = None
            best_sc = float("inf")
            for t in tables:
                tid = t["table_id"]
                if can_fit_units(hh_unplaced, tid):
                    sc = score_table(hh_unplaced, tid, hh)
                    if sc < best_sc:
                        best_sc = sc
                        best_tid = tid
            if best_tid is not None:
                for u in hh_unplaced:
                    place_unit(u, best_tid)
                continue

        # Place individual units hardest-first
        hh_unplaced.sort(
            key=lambda u: (u["wheelchair_count"] > 0, u["has_elder"], u["seat_equiv"]),
            reverse=True,
        )
        for u in hh_unplaced:
            best_tid = None
            best_sc = float("inf")
            for t in tables:
                tid = t["table_id"]
                if can_fit_units([u], tid):
                    sc = score_table([u], tid, hh)
                    if sc < best_sc:
                        best_sc = sc
                        best_tid = tid
            if best_tid is not None:
                place_unit(u, best_tid)
            else:
                still_unplaced.append(u)

    # Local swap fallback for any remaining units due to packing fragmentation
    for u in list(still_unplaced):
        if u.get("assigned_table_id") is not None:
            continue
        hh = unit_to_hh[u["unit_id"]]
        placed = False
        for t in tables:
            t_cand = t["table_id"]
            if int(t["capacity"]) < int(u["seat_equiv"]) or eff_max_wc(t_cand) < int(u["wheelchair_count"]):
                continue
            if u["wheelchair_count"] > 0 and not eff_accessible(t_cand):
                continue
            if u["has_elder"] and t["zone"] == ZONE_ENTRANCE_DRAUGHTY:
                continue
            # Try displacing 1 non-pinned unit on t_cand to any other valid table
            for ev_uid in list(t_uids[t_cand]):
                if ev_uid in pinned_unit_ids:
                    continue
                ev_u = unit_map[ev_uid]
                if not can_fit_units([u], t_cand, ignore_uids={ev_uid}):
                    continue
                ev_hh = unit_to_hh[ev_uid]
                best_dest: str | None = None
                best_sc = float("inf")
                for dt in tables:
                    d_tid = dt["table_id"]
                    if d_tid == t_cand:
                        continue
                    if can_fit_units([ev_u], d_tid):
                        sc = score_table([ev_u], d_tid, ev_hh)
                        if sc < best_sc:
                            best_sc = sc
                            best_dest = d_tid
                if best_dest is not None:
                    place_unit(ev_u, best_dest)
                    place_unit(u, t_cand)
                    placed = True
                    break
            if placed:
                break

    unassigned = [u for u in unit_map.values() if u.get("assigned_table_id") is None]
    solve_ms = max(1, int(round((time.perf_counter() - t0) * 1000)))
    if unassigned:
        return {"status": "UNSOLVABLE", "state": None, "solve_ms": solve_ms}

    _normalize_units(state)
    return {"status": "SOLVED", "state": state, "solve_ms": solve_ms}


def naive_manual_repair(
    v1_state: dict[str, Any],
    disruption_request: dict[str, Any] | list[dict[str, Any]] | None,
) -> dict[str, Any]:
    """Greedy first-fit repair without 2-hop lookahead or flex priority (benchmark comparison only)."""
    t0 = time.perf_counter()
    state = apply_disruptions_metadata(v1_state, disruption_request)
    state["version"] = int(v1_state.get("version", 1)) + 1
    _normalize_units(state)
    guests = state.get("guests", {})
    tables = state.get("tables", [])
    table_map = {t["table_id"]: t for t in tables}
    units = [u for hh in state.get("households", []) for u in hh.get("units", [])]
    unit_hh = {u["unit_id"]: hh for hh in state.get("households", []) for u in hh.get("units", [])}
    excl = {(min(e["guest_a"], e["guest_b"]), max(e["guest_a"], e["guest_b"])) for e in state.get("exclusions", [])}

    queue = [u for u in units if u.get("assigned_table_id") is None]
    for u in units:
        tid = u.get("assigned_table_id")
        if tid and u["has_elder"] and table_map[tid]["zone"] == ZONE_ENTRANCE_DRAUGHTY:
            u["assigned_table_id"] = None
            queue.append(u)
    for ga, gb in excl:
        ua = next((u for u in units if ga in u["guest_ids"]), None)
        ub = next((u for u in units if gb in u["guest_ids"]), None)
        if ua and ub and ua["unit_id"] != ub["unit_id"] and ua["assigned_table_id"] == ub["assigned_table_id"]:
            victim = ua if not unit_hh[ua["unit_id"]].get("is_pinned") else ub
            victim["assigned_table_id"] = None
            if victim not in queue:
                queue.append(victim)

    def fits(u: dict[str, Any], tid: str, skip_uid: str | None = None) -> bool:
        t = table_map[tid]
        if u["wheelchair_count"] > 0 and not t.get("is_accessible"):
            return False
        if u["has_elder"] and t["zone"] != ZONE_HEATED:
            return False
        occ = [x for x in units if x.get("assigned_table_id") == tid and x["unit_id"] != skip_uid]
        if sum(x["seat_equiv"] for x in occ) + u["seat_equiv"] > t["capacity"]:
            return False
        if sum(x["wheelchair_count"] for x in occ) + u["wheelchair_count"] > t["max_wheelchairs"]:
            return False
        occ_g = {g for x in occ for g in x["guest_ids"]}
        return not any((min(g, og), max(g, og)) in excl for g in u["guest_ids"] for og in occ_g)

    for u in queue:
        placed = False
        for t in tables:
            if fits(u, t["table_id"]):
                u["assigned_table_id"] = t["table_id"]
                placed = True
                break
        if not placed:
            for t in tables:
                cand = [x for x in units if x.get("assigned_table_id") == t["table_id"] and not unit_hh[x["unit_id"]].get("is_pinned") and not x["has_elder"] and x["wheelchair_count"] == 0]
                for ev in cand:
                    if fits(u, t["table_id"], skip_uid=ev["unit_id"]):
                        dest = next((dt["table_id"] for dt in tables if dt["table_id"] != t["table_id"] and fits(ev, dt["table_id"])), None)
                        if dest:
                            ev["assigned_table_id"] = dest
                            u["assigned_table_id"] = t["table_id"]
                            placed = True
                            break
                if placed:
                    break
        if not placed:
            return {"status": "UNSOLVABLE", "state": None, "solve_ms": max(1, int(round((time.perf_counter() - t0) * 1000)))}
    return {"status": "SOLVED", "state": state, "solve_ms": max(1, int(round((time.perf_counter() - t0) * 1000)))}
```

### D. `engine/solver.py` (Key Sections with Line Numbers)

> Boilerplate summary:
> - L58–L95: `_merge_overrides`, `_compute_unit_stats` (`seat_equiv = 2 if is_wc else 1`), `_normalize_state_units`.
> - L98–L292: `_SolverContext.__init__`, incremental per-table load counters (`table_seats`, `table_guests_cnt`, `table_wc`, `table_elders`, `table_unit_ids`, `table_guest_ids`), `eff_accessible`, `eff_max_wheelchairs`, `is_pinned_locked`, `is_evictable`, `assign_unit`, `_check_exclusions_at_table`, `_check_caregivers_at_table`.
> - L294–L404: `can_place_unit` & `can_place_group` (H1–H6 hard feasibility checks; note `require_heated_for_elders: bool = True` on L299).
> - L476–L515: `record_move`, `_eviction_sort_key`.
> - L518–L606: `_try_place_direct` (L0) and `_find_direct_destinations_for_subset`.
> - L1052–L1099: `_group_caregiver_cliques` (union-find over `caregiver_id`) and `_make_sub_unit`.

#### Soft-Cost Function `J` (`_SolverContext.placement_delta_cost`, L406–L474) + `SOFT_WEIGHTS` (`engine/model.py` L43–L52)

```python
# engine/model.py L43-L52:
SOFT_WEIGHTS: dict[str, float] = {
    "move_flex_guest": 1.0,
    "move_standard_guest": 2.5,
    "split_adjacent": 6.0,
    "split_non_adjacent": 12.0,
    "elder_main_hall": 4.0,
    "underfilled_table": 3.0,
    "open_flex_table": 1.5,
}
UNDERFILLED_TABLE_THRESHOLD = 4
```

```python
# engine/solver.py L406-L474:
    def placement_delta_cost(
        self,
        unit: dict[str, Any],
        tid: str,
        source_tid_override: str | None = None,
        extra_evicted_from_tid: int = 0,
    ) -> float:
        """Compute soft-cost objective J delta for placing ``unit`` onto ``tid``."""
        uid = unit["unit_id"]
        hh = self.unit_to_hh[uid]
        t = self.table_map[tid]
        gids = unit.get("guest_ids", [])
        n_guests = len(gids)
        _, u_wc, u_has_elder, u_elder_cnt = _compute_unit_stats(unit, self.guests)

        cost = 0.0
        # 1. Guest relocation cost relative to v1 assignment
        v1_tid = self.v1_guest_table.get(gids[0]) if gids else None
        if v1_tid is not None and tid != v1_tid:
            weight = SOFT_WEIGHTS["move_flex_guest"] if hh.get("is_flex") else SOFT_WEIGHTS["move_standard_guest"]
            cost += weight * n_guests

        # 2. Elder in MAIN_HALL
        if u_elder_cnt > 0 and t["zone"] == ZONE_MAIN_HALL:
            cost += SOFT_WEIGHTS["elder_main_hall"] * u_elder_cnt

        # 3. Opening an untouched is_flex_table
        if t.get("is_flex_table") and tid in self.empty_in_v1_flex and self.table_guests_cnt[tid] == 0:
            cost += SOFT_WEIGHTS["open_flex_table"]

        # 4. Underfilled non-flex destination/source table check
        if not t.get("is_flex_table"):
            cur_cnt = self.table_guests_cnt[tid] - extra_evicted_from_tid
            new_cnt = max(0, cur_cnt) + n_guests
            if 0 < cur_cnt < UNDERFILLED_TABLE_THRESHOLD <= new_cnt:
                cost -= SOFT_WEIGHTS["underfilled_table"]
            elif cur_cnt == 0 and 0 < new_cnt < UNDERFILLED_TABLE_THRESHOLD:
                cost += SOFT_WEIGHTS["underfilled_table"]

        src_tid = source_tid_override if source_tid_override is not None else unit.get("assigned_table_id")
        if src_tid and src_tid != tid and src_tid in self.table_map:
            src_t = self.table_map[src_tid]
            if not src_t.get("is_flex_table"):
                src_before = self.table_guests_cnt[src_tid]
                src_after = src_before - n_guests
                if src_before >= UNDERFILLED_TABLE_THRESHOLD > src_after > 0:
                    cost += SOFT_WEIGHTS["underfilled_table"]

        # 5. Household split cost across tables
        sibling_tids = {
            sib["assigned_table_id"]
            for sib in hh.get("units", [])
            if sib["unit_id"] != uid and sib.get("assigned_table_id") is not None
        }
        if sibling_tids and tid not in sibling_tids:
            adj_set = set(t.get("adjacent_ids", []))
            if sibling_tids & adj_set:
                cost += SOFT_WEIGHTS["split_adjacent"]
            else:
                cost += SOFT_WEIGHTS["split_non_adjacent"]

        # Tiny deterministic tie-breakers (never outweigh real SOFT_WEIGHTS)
        if not u_has_elder and t["zone"] == ZONE_HEATED:
            cost += 0.05
        if u_wc == 0 and self.eff_accessible(tid):
            cost += 0.02
        if t.get("is_flex_table"):
            cost += 0.01
        return cost
```

#### L1 Eviction, L2 2-Hop Cascade, L0–L2 Dispatch, Whole-Household, & L3 Split (L609–L1185)

```python
# engine/solver.py L609-L934:
def _try_level_1_eviction(
    ctx: _SolverContext,
    unit: dict[str, Any],
    u_reason_code: str,
    conflict_label: str | None = None,
) -> bool:
    """Level 1: 1-hop eviction of 1..3 movable units on t_target directly to slack tables."""
    u_seats, u_wc, u_has_elder, _ = _compute_unit_stats(unit, ctx.guests)
    u_hh = ctx.unit_to_hh[unit["unit_id"]]
    u_hh_name = u_hh.get("name", u_hh["household_id"])

    best_plan: tuple[float, str, list[dict[str, Any]], dict[str, str]] | None = None

    for t in ctx.tables:
        t_target = t["table_id"]
        if int(t["capacity"]) < u_seats or ctx.eff_max_wheelchairs(t_target) < u_wc:
            continue
        if u_wc > 0 and not ctx.eff_accessible(t_target):
            continue
        if u_has_elder:
            if t["zone"] == ZONE_ENTRANCE_DRAUGHTY:
                continue
            if not ctx.overrides.get(OVERRIDE_ALLOW_MAIN_HALL_ELDER) and t["zone"] != ZONE_HEATED:
                continue
        if unit["unit_id"] in ctx.v1_unit_table and ctx.is_pinned_locked(unit["unit_id"]):
            if t_target != ctx.v1_unit_table[unit["unit_id"]]:
                continue

        movable_uids = [
            uid for uid in ctx.table_unit_ids[t_target]
            if ctx.is_evictable(uid, allow_elder_eviction=False)
        ]
        if not movable_uids:
            continue
        movable_uids.sort(key=lambda uid: _eviction_sort_key(ctx, uid))
        candidate_uids = movable_uids[:8]

        # Upper bound check: even evicting all movable units must suffice
        if not ctx.can_place_unit(unit, t_target, ignore_unit_ids=set(movable_uids)):
            continue

        found_for_table = False
        for k in (1, 2, 3):
            if k > len(candidate_uids):
                break
            for combo in itertools.combinations(candidate_uids, k):
                ev_ids = set(combo)
                if not ctx.can_place_unit(unit, t_target, ignore_unit_ids=ev_ids):
                    continue
                ev_units = [ctx.unit_map[eid] for eid in combo]
                ok, dest_map, ev_cost = _find_direct_destinations_for_subset(
                    ctx, ev_units, excluded_tids={t_target}
                )
                if not ok:
                    continue
                ev_guest_cnt = sum(len(eu.get("guest_ids", [])) for eu in ev_units)
                u_cost = ctx.placement_delta_cost(
                    unit, t_target, extra_evicted_from_tid=ev_guest_cnt
                )
                tot_cost = u_cost + ev_cost
                if best_plan is None or tot_cost < best_plan[0]:
                    best_plan = (tot_cost, t_target, ev_units, dest_map)
                found_for_table = True
            if found_for_table:
                # Minimal eviction cardinality found for this table; skip larger k
                break

    if best_plan is None:
        return False

    _, t_target, ev_units, dest_map = best_plan
    ctx.max_escalation_level = max(ctx.max_escalation_level, 1)

    for eu in ev_units:
        e_uid = eu["unit_id"]
        e_hh = ctx.unit_to_hh[e_uid]
        e_from = ctx.v1_unit_table.get(e_uid) or eu.get("assigned_table_id")
        e_dest = dest_map[e_uid]
        ctx.assign_unit(e_uid, e_dest)
        if conflict_label:
            e_reason = REASON_FEUD_SEPARATION_SWAP
        elif e_hh.get("is_flex"):
            e_reason = REASON_EVICT_FLEX_FOR_PRIORITY
        else:
            e_reason = REASON_EVICT_STANDARD_FOR_PRIORITY
        ctx.record_move(
            eu,
            from_tid=e_from,
            to_tid=e_dest,
            reason_code=e_reason,
            hop_depth=1,
            priority_household=u_hh_name,
            conflict_label=conflict_label,
        )

    u_from = ctx.v1_unit_table.get(unit["unit_id"])
    eff_u_reason = REASON_SEATED_AFTER_EVICTION if u_reason_code == REASON_DIRECT_FIT else u_reason_code
    ctx.assign_unit(unit["unit_id"], t_target)
    ctx.record_move(
        unit,
        from_tid=u_from,
        to_tid=t_target,
        reason_code=eff_u_reason,
        hop_depth=1,
        conflict_label=conflict_label,
    )
    return True


def _try_level_2_two_hop(
    ctx: _SolverContext,
    unit: dict[str, Any],
    u_reason_code: str,
    conflict_label: str | None = None,
) -> bool:
    """Level 2: bounded 2-hop ejection chain (u -> t_target, e1 -> t_mid, e2 -> t_dest)."""
    u_seats, u_wc, u_has_elder, _ = _compute_unit_stats(unit, ctx.guests)
    u_hh = ctx.unit_to_hh[unit["unit_id"]]
    u_hh_name = u_hh.get("name", u_hh["household_id"])

    best_chain: tuple[
        float,
        str,
        dict[str, Any],
        str,
        list[dict[str, Any]],
        dict[str, str],
        list[dict[str, Any]],
        dict[str, str],
    ] | None = None

    for t in ctx.tables:
        t_target = t["table_id"]
        if int(t["capacity"]) < u_seats or ctx.eff_max_wheelchairs(t_target) < u_wc:
            continue
        if u_wc > 0 and not ctx.eff_accessible(t_target):
            continue
        if u_has_elder:
            if t["zone"] == ZONE_ENTRANCE_DRAUGHTY:
                continue
            if not ctx.overrides.get(OVERRIDE_ALLOW_MAIN_HALL_ELDER) and t["zone"] != ZONE_HEATED:
                continue
        if unit["unit_id"] in ctx.v1_unit_table and ctx.is_pinned_locked(unit["unit_id"]):
            if t_target != ctx.v1_unit_table[unit["unit_id"]]:
                continue

        movable_target = [
            uid for uid in ctx.table_unit_ids[t_target]
            if ctx.is_evictable(uid, allow_elder_eviction=False)
        ]
        if not movable_target:
            continue
        if not ctx.can_place_unit(unit, t_target, ignore_unit_ids=set(movable_target)):
            continue
        movable_target.sort(key=lambda uid: _eviction_sort_key(ctx, uid))
        cand_target = movable_target[:6]

        # Candidate eviction sets on t_target (size 1 or 2) where 1 unit (e1) does a 2nd hop
        ev_sets: list[tuple[str, ...]] = []
        for k in (1, 2):
            if k <= len(cand_target):
                for combo in itertools.combinations(cand_target, k):
                    if ctx.can_place_unit(unit, t_target, ignore_unit_ids=set(combo)):
                        ev_sets.append(combo)
                if ev_sets:
                    break

        for combo in ev_sets[:15]:
            # Try picking e1 from combo (others in combo go direct L0)
            for e1_uid in combo:
                e1 = ctx.unit_map[e1_uid]
                others = [ctx.unit_map[oid] for oid in combo if oid != e1_uid]
                ok_others, others_dest, others_cost = _find_direct_destinations_for_subset(
                    ctx, others, excluded_tids={t_target}
                )
                if not ok_others:
                    continue

                e1_seats, e1_wc, _, _ = _compute_unit_stats(e1, ctx.guests)
                # Select top-8 candidate t_mid tables for e1
                mid_candidates: list[tuple[int, str]] = []
                for mt in ctx.tables:
                    t_mid = mt["table_id"]
                    if t_mid == t_target:
                        continue
                    if int(mt["capacity"]) < e1_seats or ctx.eff_max_wheelchairs(t_mid) < e1_wc:
                        continue
                    movable_mid = [
                        muid for muid in ctx.table_unit_ids[t_mid]
                        if ctx.is_evictable(muid, allow_elder_eviction=False)
                    ]
                    if not movable_mid:
                        continue
                    if not ctx.can_place_unit(e1, t_mid, ignore_unit_ids=set(movable_mid)):
                        continue
                    free_mid = int(mt["capacity"]) - ctx.table_seats[t_mid]
                    mid_candidates.append((-free_mid, t_mid))
                mid_candidates.sort()

                for _, t_mid in mid_candidates[:8]:
                    movable_mid = [
                        muid for muid in ctx.table_unit_ids[t_mid]
                        if ctx.is_evictable(muid, allow_elder_eviction=False)
                    ]
                    movable_mid.sort(key=lambda uid: _eviction_sort_key(ctx, uid))
                    cand_mid = movable_mid[:6]
                    for k2 in (1, 2):
                        if k2 > len(cand_mid):
                            break
                        found_mid = False
                        for combo2 in itertools.combinations(cand_mid, k2):
                            ev2_ids = set(combo2)
                            if not ctx.can_place_unit(e1, t_mid, ignore_unit_ids=ev2_ids):
                                continue
                            e2_units = [ctx.unit_map[x] for x in combo2]
                            # Account for `others` already placed if they landed on t_mid? Keep distinct!
                            excl_tids = {t_target, t_mid}
                            ok2, e2_dest, e2_cost = _find_direct_destinations_for_subset(
                                ctx, e2_units, excluded_tids=excl_tids
                            )
                            if not ok2:
                                continue
                            # Ensure `others` don't collide on t_mid if any landed on t_mid
                            if any(d == t_mid for d in others_dest.values()):
                                ok_others2, others_dest2, others_cost2 = _find_direct_destinations_for_subset(
                                    ctx, others, excluded_tids=excl_tids
                                )
                                if not ok_others2:
                                    continue
                                cur_others_dest, cur_others_cost = others_dest2, others_cost2
                            else:
                                cur_others_dest, cur_others_cost = others_dest, others_cost

                            e2_g_cnt = sum(len(eu.get("guest_ids", [])) for eu in e2_units)
                            ev_target_g_cnt = sum(len(ctx.unit_map[x].get("guest_ids", [])) for x in combo)
                            c_u = ctx.placement_delta_cost(unit, t_target, extra_evicted_from_tid=ev_target_g_cnt)
                            c_e1 = ctx.placement_delta_cost(e1, t_mid, extra_evicted_from_tid=e2_g_cnt)
                            tot = c_u + c_e1 + e2_cost + cur_others_cost
                            if best_chain is None or tot < best_chain[0]:
                                best_chain = (
                                    tot,
                                    t_target,
                                    e1,
                                    t_mid,
                                    e2_units,
                                    e2_dest,
                                    others,
                                    cur_others_dest,
                                )
                            found_mid = True
                        if found_mid:
                            break

    if best_chain is None:
        return False

    _, t_target, e1, t_mid, e2_units, e2_dest, others, others_dest = best_chain
    ctx.max_escalation_level = max(ctx.max_escalation_level, 2)

    for eu in e2_units:
        e2_uid = eu["unit_id"]
        e2_from = ctx.v1_unit_table.get(e2_uid) or eu.get("assigned_table_id")
        e2_to = e2_dest[e2_uid]
        ctx.assign_unit(e2_uid, e2_to)
        ctx.record_move(
            eu,
            from_tid=e2_from,
            to_tid=e2_to,
            reason_code=REASON_TWO_HOP_CASCADE,
            hop_depth=2,
            priority_household=u_hh_name,
        )

    for ou in others:
        o_uid = ou["unit_id"]
        o_from = ctx.v1_unit_table.get(o_uid) or ou.get("assigned_table_id")
        o_to = others_dest[o_uid]
        ctx.assign_unit(o_uid, o_to)
        ctx.record_move(
            ou,
            from_tid=o_from,
            to_tid=o_to,
            reason_code=REASON_EVICT_STANDARD_FOR_PRIORITY,
            hop_depth=1,
            priority_household=u_hh_name,
        )

    e1_uid = e1["unit_id"]
    e1_from = ctx.v1_unit_table.get(e1_uid) or e1.get("assigned_table_id")
    ctx.assign_unit(e1_uid, t_mid)
    ctx.record_move(
        e1,
        from_tid=e1_from,
        to_tid=t_mid,
        reason_code=REASON_TWO_HOP_CASCADE,
        hop_depth=2,
        priority_household=u_hh_name,
    )

    u_from = ctx.v1_unit_table.get(unit["unit_id"])
    eff_u_reason = REASON_SEATED_AFTER_EVICTION if u_reason_code == REASON_DIRECT_FIT else u_reason_code
    ctx.assign_unit(unit["unit_id"], t_target)
    ctx.record_move(
        unit,
        from_tid=u_from,
        to_tid=t_target,
        reason_code=eff_u_reason,
        hop_depth=2,
        conflict_label=conflict_label,
    )
    return True


def _try_place_unit_l0_to_l2(
    ctx: _SolverContext,
    unit: dict[str, Any],
    u_reason_code: str,
    conflict_label: str | None = None,
) -> bool:
    if _try_place_direct(ctx, unit, u_reason_code, conflict_label=conflict_label):
        return True
    if _try_level_1_eviction(ctx, unit, u_reason_code, conflict_label=conflict_label):
        return True
    if _try_level_2_two_hop(ctx, unit, u_reason_code, conflict_label=conflict_label):
        return True
    return False
```

```python
# engine/solver.py L1102-L1185:
def _try_level_3_split_unit(
    ctx: _SolverContext,
    unit: dict[str, Any],
) -> bool:
    """Level 3: controlled non-atomic unit split preserving atomic/caregiver pairs."""
    if unit.get("is_atomic", False):
        return False
    gids = list(unit.get("guest_ids", []))
    cliques = _group_caregiver_cliques(gids, ctx.guests)
    if len(cliques) <= 1:
        return False

    # Sort cliques hardest-first (wheelchair/elder first)
    cliques.sort(
        key=lambda cl: (
            any(ctx.guests.get(g, {}).get("is_wheelchair", False) for g in cl),
            any(ctx.guests.get(g, {}).get("is_elder", False) for g in cl),
            len(cl),
        ),
        reverse=True,
    )

    uid = unit["unit_id"]
    hh = ctx.unit_to_hh[uid]
    orig_v1_tid = ctx.v1_unit_table.get(uid)

    # Snapshot household units & assignments for clean rollback if split fails
    saved_units = copy.deepcopy(hh["units"])
    saved_assignments = {u["unit_id"]: u.get("assigned_table_id") for h in ctx.state["households"] for u in h["units"]}
    saved_records = list(ctx.move_records)

    # Greedy partition of cliques: try largest prefix that fits via L0-L2, repeat for remainder
    remaining = list(cliques)
    placed_subs: list[dict[str, Any]] = []
    sub_idx = 0

    # Replace original unit in hh["units"] dynamically as we place sub-units
    hh["units"] = [u for u in hh["units"] if u["unit_id"] != uid]
    ctx.unit_map.pop(uid, None)
    ctx.unit_to_hh.pop(uid, None)

    failed = False
    while remaining:
        sub_idx += 1
        placed_chunk = False
        # Try largest prefix size k = len(remaining)..1
        for k in range(len(remaining), 0, -1):
            chunk_gids = [g for cl in remaining[:k] for g in cl]
            sub_id = f"{uid}__S{sub_idx}"
            sub_unit = _make_sub_unit(unit, sub_id, chunk_gids, ctx.guests)
            hh["units"].append(sub_unit)
            ctx.unit_map[sub_id] = sub_unit
            ctx.unit_to_hh[sub_id] = hh

            if _try_place_unit_l0_to_l2(ctx, sub_unit, REASON_CONTROLLED_HOUSEHOLD_SPLIT):
                if orig_v1_tid is not None:
                    ctx.move_records[-1]["from_table_id"] = orig_v1_tid
                placed_subs.append(sub_unit)
                remaining = remaining[k:]
                placed_chunk = True
                break
            else:
                hh["units"].pop()
                ctx.unit_map.pop(sub_id, None)
                ctx.unit_to_hh.pop(sub_id, None)

        if not placed_chunk:
            failed = True
            break

    if failed:
        # Rollback
        hh["units"] = saved_units
        ctx.unit_map = {u["unit_id"]: u for h in ctx.state["households"] for u in h["units"]}
        ctx.unit_to_hh = {u["unit_id"]: h for h in ctx.state["households"] for u in h["units"]}
        for u_id, tid in saved_assignments.items():
            if u_id in ctx.unit_map:
                ctx.unit_map[u_id]["assigned_table_id"] = tid
        ctx.rebuild_loads()
        ctx.move_records = saved_records
        return False

    ctx.max_escalation_level = max(ctx.max_escalation_level, 3)
    return True
```

#### `_causal_order_records` & `_build_audit_trail` (L1188–L1336)

```python
# engine/solver.py L1188-L1336:
def _causal_order_records(entries: list[tuple[dict[str, Any], bool]]) -> list[tuple[dict[str, Any], bool]]:
    """Order audit entries so any evacuation from table T precedes any placement into T."""
    n = len(entries)
    if n <= 1:
        return entries

    adj: list[list[int]] = [[] for _ in range(n)]
    indeg = [0] * n
    by_to_tid: dict[str, list[int]] = {}
    for j, (rec, _) in enumerate(entries):
        to_tid = rec.get("to_table_id")
        if to_tid is not None:
            by_to_tid.setdefault(to_tid, []).append(j)

    for i, (rec, _) in enumerate(entries):
        from_tid = rec.get("from_table_id")
        if from_tid is None:
            continue
        for j in by_to_tid.get(from_tid, ()):
            if i != j:
                adj[i].append(j)
                indeg[j] += 1

    heap: list[int] = [i for i in range(n) if indeg[i] == 0]
    heapq.heapify(heap)
    placed = [False] * n
    ordered: list[tuple[dict[str, Any], bool]] = []

    while len(ordered) < n:
        if not heap:
            # Break any cycle deterministically (e.g., mutual 2-table swap), preferring evacuations first.
            rem = min(
                (i for i in range(n) if not placed[i]),
                key=lambda idx: (0 if entries[idx][0].get("from_table_id") is not None else 1, idx),
            )
            heapq.heappush(heap, rem)

        idx = heapq.heappop(heap)
        if placed[idx]:
            continue
        placed[idx] = True
        ordered.append(entries[idx])
        for nxt in adj[idx]:
            if not placed[nxt]:
                indeg[nxt] -= 1
                if indeg[nxt] == 0:
                    heapq.heappush(heap, nxt)

    return ordered


def _build_audit_trail(ctx: _SolverContext) -> list[dict[str, Any]]:
    """Build schema-valid AuditCard list in causal order with 100% AUDIT_COMPLETENESS."""
    # Index the primary causal record per unit_id
    record_by_unit: dict[str, dict[str, Any]] = {}
    for rec in ctx.move_records:
        record_by_unit[rec["unit_id"]] = rec

    covered_transitions: set[tuple[str, str | None, str | None]] = set()
    raw_entries: list[tuple[dict[str, Any], bool]] = []

    # Collect moved/seated units coalescing each unit's final net transition
    seen_units: set[str] = set()
    for rec in ctx.move_records:
        uid = rec["unit_id"]
        if uid in seen_units:
            continue
        final_rec = record_by_unit[uid]
        u = ctx.unit_map.get(uid)
        if u is None:
            continue
        to_tid = u.get("assigned_table_id")
        gids = u.get("guest_ids", [])
        v1_tids = [ctx.v1_guest_table.get(g) for g in gids if g in ctx.v1_guest_table]
        from_tid = v1_tids[0] if v1_tids else None

        # Skip no-op moves where v1 == v2
        if from_tid is not None and from_tid == to_tid:
            continue
        seen_units.add(uid)

        card_rec = dict(final_rec)
        card_rec["from_table_id"] = from_tid
        card_rec["to_table_id"] = to_tid
        is_new_flex = bool(to_tid and to_tid in ctx.empty_in_v1_flex)
        raw_entries.append((card_rec, is_new_flex))
        for gid in gids:
            covered_transitions.add((gid, from_tid, to_tid))

    # Safety pass: guarantee every v1 guest whose table changed is covered
    v2_g2t = build_guest_to_table_map(ctx.state)
    for hh in ctx.state.get("households", []):
        hh_name = hh.get("name", hh["household_id"])
        for u in hh.get("units", []):
            uid = u["unit_id"]
            to_tid = u.get("assigned_table_id")
            for gid in u.get("guest_ids", []):
                v1_tid = ctx.v1_guest_table.get(gid)
                if v1_tid is not None and v2_g2t.get(gid) != v1_tid:
                    if (gid, v1_tid, to_tid) not in covered_transitions:
                        fallback_rec = {
                            "unit_id": uid,
                            "household_id": hh["household_id"],
                            "household_name": hh_name,
                            "guest_count": len(u["guest_ids"]),
                            "seat_equiv": u["seat_equiv"],
                            "from_table_id": v1_tid,
                            "to_table_id": to_tid,
                            "reason_code": REASON_EVICT_STANDARD_FOR_PRIORITY,
                        }
                        raw_entries.append((fallback_rec, False))
                        for g in u["guest_ids"]:
                            covered_transitions.add((g, v1_tid, to_tid))

    # Cancelled households from v1
    disr_items = (
        ctx.disruption_request.get("disruptions", [])
        if isinstance(ctx.disruption_request, dict)
        else (ctx.disruption_request or [])
    )
    cancelled_hids = {
        d["household_id"]
        for d in disr_items
        if isinstance(d, dict) and d.get("type") == DISRUPTION_CANCEL_HOUSEHOLD
    }
    if cancelled_hids:
        v1_guests = ctx.v1_state.get("guests", {})
        for hh in ctx.v1_state.get("households", []):
            if hh["household_id"] in cancelled_hids:
                for u in hh.get("units", []):
                    gids = u.get("guest_ids", [])
                    seat_eq = sum(2 if v1_guests.get(g, {}).get("is_wheelchair") else 1 for g in gids)
                    rec = {
                        "unit_id": u["unit_id"],
                        "household_id": hh["household_id"],
                        "household_name": hh.get("name", hh["household_id"]),
                        "guest_count": len(gids),
                        "seat_equiv": seat_eq,
                        "from_table_id": u.get("assigned_table_id"),
                        "to_table_id": None,
                        "reason_code": REASON_CANCEL_HOUSEHOLD,
                    }
                    raw_entries.append((rec, False))

    ordered_entries = _causal_order_records(raw_entries)
    return [
        build_audit_card(f"AUD_{seq:03d}", card_rec, ctx.table_labels, is_new_flex=is_new_flex)
        for seq, (card_rec, is_new_flex) in enumerate(ordered_entries, start=1)
    ]
```

#### L4 `blocker_diagnostics` + Override Dry-Run Simulation & Delta Isolation / Escalation Entrypoints (L1339–L1634)

```python
# engine/solver.py L1339-L1634:
def _build_blocker_diagnostics(
    ctx: _SolverContext,
    blocked_unit: dict[str, Any],
    v1_state: dict[str, Any],
    disruption_request: dict[str, Any] | list[dict[str, Any]] | None,
    eff_overrides: dict[str, bool],
) -> dict[str, Any]:
    """Level 4: build exact BlockerDiagnostics with 3 real dry-run override simulations."""
    b_seats, b_wc, b_elder, _ = _compute_unit_stats(blocked_unit, ctx.guests)
    b_uid = blocked_unit["unit_id"]
    b_hh = ctx.unit_to_hh.get(b_uid, {})
    b_hh_name = b_hh.get("name", b_hh.get("household_id", b_uid))

    # Candidate tables matching the blocked unit's hard requirements
    if b_elder and b_wc > 0:
        cand_tables = [t for t in ctx.tables if t["zone"] == ZONE_HEATED and ctx.eff_accessible(t["table_id"])]
        code = "H3" if not eff_overrides.get(OVERRIDE_ALLOW_MAIN_HALL_ELDER) else "H2"
    elif b_elder:
        cand_tables = [t for t in ctx.tables if t["zone"] == ZONE_HEATED]
        code = "H3"
    elif b_wc > 0:
        cand_tables = [t for t in ctx.tables if ctx.eff_accessible(t["table_id"])]
        code = "H2"
    else:
        cand_tables = list(ctx.tables)
        code = "H1"

    if not cand_tables:
        cand_tables = list(ctx.tables)

    cand_ids = [t["table_id"] for t in cand_tables]
    pinned_seats = 0
    elder_wc_seats = 0
    movable_seats = 0
    total_free = 0
    wc_free = 0

    for t in cand_tables:
        tid = t["table_id"]
        total_free += max(0, int(t["capacity"]) - ctx.table_seats[tid])
        wc_free += max(0, ctx.eff_max_wheelchairs(tid) - ctx.table_wc[tid])
        for uid in ctx.table_unit_ids[tid]:
            u = ctx.unit_map[uid]
            s = u["seat_equiv"]
            if ctx.is_pinned_locked(uid):
                pinned_seats += s
            if u.get("has_elder") or u.get("wheelchair_count", 0) > 0:
                elder_wc_seats += s
            elif not ctx.is_pinned_locked(uid):
                movable_seats += s

    deficit_seats = max(0, b_seats - (total_free + movable_seats))
    if deficit_seats == 0:
        deficit_seats = b_seats
    deficit_wc = max(0, b_wc - wc_free)

    zone_desc = "HEATED + ACCESSIBLE" if (b_elder and b_wc > 0) else ("HEATED" if b_elder else "ACCESSIBLE")
    reason_summary = (
        f"Blocked unit {b_hh_name} ({b_uid}, {b_seats} seats, {b_wc} wheelchair) could not be placed: "
        f"{zone_desc} tables ({', '.join(cand_ids)}) hold {pinned_seats} pinned VIP seats and "
        f"{elder_wc_seats} elder/wheelchair seats with only {total_free} free and {movable_seats} movable seats."
    )
    blocking_constraints = [
        {
            "code": code,
            "description": (
                f"{zone_desc} zone lacks {deficit_seats} seat(s) and {deficit_wc} wheelchair slot(s) "
                f"for {b_hh_name} under strict H1-H6 rules."
            ),
            "deficit_seats": deficit_seats,
            "deficit_wheelchair_slots": deficit_wc,
            "affected_table_ids": cand_ids,
        }
    ]

    # Run 3 real dry-run simulations toggling each override individually
    override_previews: list[dict[str, Any]] = []
    for ov_key in OVERRIDE_KEYS:
        label, desc = _OVERRIDE_META[ov_key]
        sim_overrides = dict(eff_overrides)
        sim_overrides[ov_key] = True
        sim_res = _repair_plan_impl(
            v1_state,
            disruption_request,
            overrides=sim_overrides,
            compute_previews=False,
        )
        pred_status = sim_res["status"]
        moved_cnt = 0
        if pred_status == "SOLVED" and sim_res["state"] is not None:
            v1_g2t = ctx.v1_guest_table
            v2_g2t = build_guest_to_table_map(sim_res["state"])
            moved_cnt = sum(
                1 for gid, t1 in v1_g2t.items()
                if t1 is not None and gid in v2_g2t and v2_g2t[gid] != t1
            )
            tradeoff = (
                f"Resolves blockage via L{sim_res['escalation_level']}; "
                f"seats {b_hh_name} while relocating {moved_cnt} existing guest(s)."
            )
        else:
            tradeoff = (
                f"Still UNSOLVABLE with {ov_key}=True: remaining H1-H6 constraints "
                f"still block {b_hh_name} ({b_seats} seats, {b_wc} wheelchair)."
            )

        override_previews.append(
            {
                "override_key": ov_key,
                "label": label,
                "description": desc,
                "predicted_status": pred_status,
                "estimated_moved_guests": moved_cnt,
                "tradeoff_summary": tradeoff,
            }
        )

    return {
        "reason_summary": reason_summary,
        "blocking_constraints": blocking_constraints,
        "override_previews": override_previews,
    }


def _repair_plan_impl(
    v1_state: dict[str, Any],
    disruption_request: dict[str, Any] | list[dict[str, Any]] | None,
    overrides: dict[str, bool] | None = None,
    compute_previews: bool = True,
) -> dict[str, Any]:
    t0 = time.perf_counter()
    eff_overrides = _merge_overrides(disruption_request, overrides)
    ctx = _SolverContext(v1_state, disruption_request, eff_overrides)

    # Step 0: Delta Isolation -> pop affected units into unplaced_queue
    unplaced_uids: list[str] = []
    seen_popped: set[str] = set()

    def pop_unit(uid: str, reason: str, conflict_label: str | None = None) -> None:
        if uid in seen_popped:
            return
        seen_popped.add(uid)
        ctx.assign_unit(uid, None)
        ctx.unit_displace_reason[uid] = (reason, conflict_label or "")
        unplaced_uids.append(uid)

    # 0a. New unplaced units (from ADD_HOUSEHOLD)
    for hh in ctx.state.get("households", []):
        for u in hh.get("units", []):
            if u.get("assigned_table_id") is None:
                uid = u["unit_id"]
                seen_popped.add(uid)
                ctx.unit_displace_reason[uid] = (REASON_DIRECT_FIT, "")
                unplaced_uids.append(uid)

    # 0b. Elders on ENTRANCE_DRAUGHTY tables (from DOWNGRADE_TABLE_ZONE)
    for t in ctx.tables:
        if t["zone"] == ZONE_ENTRANCE_DRAUGHTY:
            for uid in list(ctx.table_unit_ids[t["table_id"]]):
                u = ctx.unit_map[uid]
                if u.get("has_elder"):
                    pop_unit(uid, REASON_HEATER_FAILURE_EVACUATION)

    # 0c. Active exclusions sharing a table
    for excl in ctx.state.get("exclusions", []):
        ga, gb = excl["guest_a"], excl["guest_b"]
        label = excl.get("label", "active seating exclusion")
        # Find current units/tables of ga, gb
        ua = next((u for u in ctx.unit_map.values() if ga in u.get("guest_ids", [])), None)
        ub = next((u for u in ctx.unit_map.values() if gb in u.get("guest_ids", [])), None)
        if ua is None or ub is None:
            continue
        ta, tb = ua.get("assigned_table_id"), ub.get("assigned_table_id")
        if ta is None or tb is None or ta != tb:
            continue
        if ua["unit_id"] == ub["unit_id"]:
            # Same unit conflict: pop for L3 split if non-atomic, else L4 blocker
            pop_unit(ua["unit_id"], REASON_FEUD_SEPARATION_RELOCATE, label)
            continue

        a_mov = not ctx.is_pinned_locked(ua["unit_id"])
        b_mov = not ctx.is_pinned_locked(ub["unit_id"])
        if not a_mov and not b_mov:
            # Both pinned: pop one to surface H4/H6 blocker at L4
            pop_unit(ua["unit_id"], REASON_FEUD_SEPARATION_RELOCATE, label)
        elif a_mov and not b_mov:
            pop_unit(ua["unit_id"], REASON_FEUD_SEPARATION_RELOCATE, label)
        elif b_mov and not a_mov:
            pop_unit(ub["unit_id"], REASON_FEUD_SEPARATION_RELOCATE, label)
        else:
            if _eviction_sort_key(ctx, ua["unit_id"]) <= _eviction_sort_key(ctx, ub["unit_id"]):
                pop_unit(ua["unit_id"], REASON_FEUD_SEPARATION_RELOCATE, label)
            else:
                pop_unit(ub["unit_id"], REASON_FEUD_SEPARATION_RELOCATE, label)

    # Sort unplaced units hardest-first: (wheelchair_count > 0, has_elder, seat_equiv) descending
    unplaced_uids.sort(
        key=lambda uid: (
            ctx.unit_map[uid].get("wheelchair_count", 0) > 0,
            ctx.unit_map[uid].get("has_elder", False),
            ctx.unit_map[uid].get("seat_equiv", 0),
        ),
        reverse=True,
    )

    # Group multi-unit newly-added households for whole-household attempt first
    handled_uids: set[str] = set()
    blocked_unit: dict[str, Any] | None = None

    for uid in unplaced_uids:
        if uid in handled_uids:
            continue
        u = ctx.unit_map[uid]
        hh = ctx.unit_to_hh[uid]
        hid = hh["household_id"]

        # Attempt whole-household single-table placement first for multi-unit added households
        if hid in ctx.added_hh_ids:
            hh_unplaced = [
                hu for hu in hh.get("units", [])
                if hu["unit_id"] not in handled_uids and hu.get("assigned_table_id") is None
            ]
            if len(hh_unplaced) > 1:
                if _try_whole_household_single_table(ctx, hh, hh_unplaced):
                    for hu in hh_unplaced:
                        handled_uids.add(hu["unit_id"])
                    continue

        reason_code, conflict_label = ctx.unit_displace_reason.get(uid, (REASON_DIRECT_FIT, ""))
        # If this unit belongs to a multi-unit household that already placed another unit elsewhere, mark split
        placed_siblings = [
            hu["assigned_table_id"]
            for hu in hh.get("units", [])
            if hu["unit_id"] != uid and hu.get("assigned_table_id") is not None
        ]
        eff_reason = REASON_CONTROLLED_HOUSEHOLD_SPLIT if placed_siblings else reason_code
        if placed_siblings:
            ctx.max_escalation_level = max(ctx.max_escalation_level, 3)

        if _try_place_unit_l0_to_l2(ctx, u, eff_reason, conflict_label=conflict_label or None):
            handled_uids.add(uid)
            continue

        if _try_level_3_split_unit(ctx, u):
            handled_uids.add(uid)
            continue

        blocked_unit = u
        break

    if blocked_unit is not None:
        ctx.max_escalation_level = 4
        blocker_diag = (
            _build_blocker_diagnostics(ctx, blocked_unit, v1_state, disruption_request, eff_overrides)
            if compute_previews
            else None
        )
        solve_ms = max(1, int(round((time.perf_counter() - t0) * 1000)))
        return {
            "status": "UNSOLVABLE",
            "state": None,
            "validation": None,
            "audit_trail": [],
            "usher_change_sheet": [],
            "blocker_diagnostics": blocker_diag,
            "move_records": [],
            "escalation_level": 4,
            "solve_ms": solve_ms,
        }

    # Finalize outputs for SOLVED plan
    _normalize_state_units(ctx.state)
    audit_trail = _build_audit_trail(ctx)
    usher_sheet = build_usher_change_sheet(v1_state, ctx.state, audit_trail)
    solve_ms = max(1, int(round((time.perf_counter() - t0) * 1000)))

    return {
        "status": "SOLVED",
        "state": ctx.state,
        "validation": None,
        "audit_trail": audit_trail,
        "usher_change_sheet": usher_sheet,
        "blocker_diagnostics": None,
        "move_records": ctx.move_records,
        "escalation_level": ctx.max_escalation_level,
        "solve_ms": solve_ms,
    }


def repair_plan(
    v1_state: dict[str, Any],
    disruption_request: dict[str, Any] | list[dict[str, Any]] | None,
    overrides: dict[str, bool] | None = None,
) -> dict[str, Any]:
    """Run L0-L4 Quiet-Repair escalation solver without mutating ``v1_state``."""
    return _repair_plan_impl(v1_state, disruption_request, overrides=overrides, compute_previews=True)
```

### E. `engine/venue_gen.py` (Fixed/Templated vs. Seed-Randomized Behavior Across Seeds `42, 101, 202, 303`)

#### Exact Breakdown of Fixed vs. Seed-Varied Structure

1. **`generate_nri_ballroom_400(seed)` (L291–L691)**:
   - **Fixed/Templated across all seeds**:
     - All 44 tables (`T01..T12` HEATED cap 10, `T01..T04` accessible `max_wheelchairs=2`; `T13..T34` MAIN_HALL cap 10, `T13..T16` accessible; `T35..T42` ENTRANCE_DRAUGHTY; `T43..T44` empty `is_flex_table=True`).
     - Tables **`T01` through `T05`** have hardcoded household compositions and seat sizes:
       - `T01`: Sharma VIP Elders (2+2, pinned, 2 wc) + 4-guest elder household (randomized surname).
       - `T02`: Patel VIP Elders (2+4, pinned, 1 wc) + Joshi Youth Flex (3, flex).
       - `T03`: Iyer Elder Care (2, pinned, 1 wc) + Desai Family (3, 2 elders) + Kohli Cousins Flex (4, flex).
       - `T04`: Kulkarni Elder Pair (2, 1 wc, unpinned) + **Bansal Youth Flex (3, flex)** + **Bhatia Friends (4, standard)**.
       - `T05`: **Verma Senior Family (`Uncle Verma`, 5 or 4 guests, 2 elders)** + **Mehra Family (`Uncle Mehra`, 5 guests, non-pinned)**.
     - Disruption is always `+6 Kapoor Family` (`U_KAPOOR_1` 3 seat-equiv + `U_KAPOOR_2` 4 seat-equiv = 7 seat-equiv) + `ADD_EXCLUSION(Uncle Verma, Uncle Mehra)` on `T05`.
     - **Impact**: Because `T04`, `T05`, and `T43` are identical in structure across seeds, Quiet Repair executes the exact same 12-guest repair (`Bansal -> T43`, `Mehra -> T43`, `Bhatia -> T05`, `Kapoor -> T04`) on seeds `42`, `101`, `202`, and `303`.
   - **Seed-Randomized across `42, 101, 202, 303`**:
     - `n_wc_pairs` (`rng.randint(8, 10)` -> 10, 10, 9, 8 across seeds 42, 101, 202, 303), `drop_idx` in `T05..T12` (1 table gets 9 seat-equiv instead of 10), `extra_seats` distribution across `T13..T42`, `_partition_seats` unit sizes on `T06..T42`, `is_flex` coin flips, surname shuffling, guest first names/honorifics, and `target_exclusions` (`rng.randint(15, 18)` random non-same-table pairs).

2. **`generate_destination_240(seed)` (L694–L811)**:
   - **Fixed/Templated**: 26 tables (`T01..T08` HEATED, `T09..T20` MAIN_HALL, `T21..T24` ENTRANCE_DRAUGHTY, `T25..T26` empty flex), `is_pinned` flags (`idx < 3, c_i == 0`), and the disruption (`DOWNGRADE_TABLE_ZONE` on `T07` and `T08` to `ENTRANCE_DRAUGHTY`).
   - **Seed-Randomized**: Every table `T01..T24` uses `_partition_seats(rng, 10)` for unit sizes, plus `is_flex` flips, surnames, guest names, and 10 random exclusions. Because `T01..T08` unit sizes vary by seed, Quiet Repair moves different guest counts (`17, 17, 21, 11` across seeds `42, 101, 202, 303`).

3. **`generate_unsolvable_overload(seed)` (L814–L975)**:
   - **Fixed/Templated**: All 12 tables (`T01..T06` HEATED, `T07..T10` MAIN_HALL, `T11` ENTRANCE_DRAUGHTY, `T12` empty flex), exact unit sizes on every table (`T01..T04`: `(2 wc, 3) + (4)` all pinned with elders/wc; `T05..T06`: `(5, 5)` all pinned elders; `T07`: `(4, 4)`; `T08..T11`: `(4, 5)`), and incoming `Singhal Elder Wheelchair Pair` (`3` seat-equiv, `1` wc).
   - **Seed-Randomized**: Shuffled surnames, guest first names/honorifics, and 4 random exclusions (`add_exclusions(4, g2t)`).

#### Key Excerpts from `engine/venue_gen.py`

```python
# engine/venue_gen.py L353-L577 (nri_ballroom_400 key templating vs randomization):
    n_wc_pairs = rng.randint(8, 10)  # 8-10 wheelchair+caregiver atomic pairs
    # Total seat_equiv across 400 guests = 400 + n_wc_pairs (408..410).
    # Pack HEATED (T01..T12) to 119 seat_equiv (1 empty seat total => 99.17% full, <= 2 empty).
    heated_wc_count = 5  # T01: 2, T02: 1, T03: 1, T04: 1 (each has max_wheelchairs=2)
    main_wc_count = n_wc_pairs - heated_wc_count  # 3..5 in T13..T16 (max 2 each)

    # Assign HEATED seat budgets (sum = 119; T01..T04 all 10/10 or 9/10 -> <3 free)
    heated_budgets = [10] * 12
    drop_idx = rng.choice([4, 5, 6, 7, 8, 9, 10, 11])
    heated_budgets[drop_idx] = 9  # 119/120 seat_equiv in HEATED (only 1 free seat)

    # Remaining seat_equiv for T13..T42 (30 tables, capacity 300):
    rem_seat_equiv = (400 + n_wc_pairs) - sum(heated_budgets)  # 289..291
    other_budgets = [9] * 30
    extra_seats = rem_seat_equiv - sum(other_budgets)  # 19..21
    indices = list(range(30))
    rng.shuffle(indices)
    for idx in indices[:extra_seats]:
        other_budgets[idx] += 1
    ...
    # T04 (HEATED + ACCESSIBLE, cap 10): 1 wc pair (3 seats) + 7 movable non-elder seats (3 + 4)
    # After evicting the 7 movable non-elder seats, T04 can absorb Kapoor's 3+4=7 seat_equiv!
    b.add_household(
        "Kulkarni Elder Pair",
        "Kulkarni",
        [{"table_id": "T04", "n_guests": 2, "n_elders": 1, "has_wheelchair": True, "is_atomic": True}],
        is_pinned=False,
        is_flex=False,
    )
    b.add_household(
        "Bansal Youth Flex",
        "Bansal",
        [{"table_id": "T04", "n_guests": 3, "n_elders": 0}],
        is_pinned=False,
        is_flex=True,
    )
    b.add_household(
        "Bhatia Friends",
        "Bhatia",
        [{"table_id": "T04", "n_guests": 4, "n_elders": 0}],
        is_pinned=False,
        is_flex=False,
    )

    # T05 (HEATED, cap 10): Uncle Verma household (5 guests, 2 elders) + Uncle Mehra household (5 or 4 non-pinned)
    verma_hh = b.add_household(
        "Verma Senior Family",
        "Verma",
        [
            {
                "table_id": "T05",
                "n_guests": 5 if heated_budgets[4] == 10 else 4,
                "n_elders": 2,
                "custom_names": ["Uncle Verma"],
            }
        ],
        is_pinned=False,
        is_flex=False,
    )
    mehra_hh = b.add_household(
        "Mehra Family",
        "Mehra",
        [
            {
                "table_id": "T05",
                "n_guests": 5,
                "n_elders": 0,
                "custom_names": ["Uncle Mehra"],
            }
        ],
        is_pinned=False,
        is_flex=False,
    )
    ...
    # T06..T12 (7 remaining HEATED tables): 3 pinned VIPs (#4, #5, #6), ~14 additional elders, plus flex/standard movable units
    for idx in range(5, 12):
        tid = f"T{idx + 1:02d}"
        budget = heated_budgets[idx]
        chunks = _partition_seats(rng, budget, has_wc=False)
```

```python
# engine/venue_gen.py L743-L765 (destination_240 randomized partitions across T01..T08):
    for idx in range(8):
        tid = f"T{idx + 1:02d}"
        chunks = _partition_seats(rng, 10, has_wc=False)
        for c_i, (n_g, _) in enumerate(chunks):
            sur = next_sur()
            if idx in (6, 7):  # T07, T08 downgraded tables
                n_eld = 2 if c_i == 0 else 0
                is_pin = False
                is_flx = False
            else:
                is_pin = (idx < 3) and (c_i == 0)
                n_eld = 2 if (c_i == 0) else 0
                is_flx = (not is_pin) and (n_eld == 0) and (rng.random() < 0.5)
```

```python
# engine/venue_gen.py L869-L912 (unsolvable_overload fixed unit structure):
    # Pack T01..T04 (HEATED + ACCESSIBLE) 100% with 1 wheelchair pair (3 seat_equiv, pinned)
    # + 7 seats of pinned VIP elders (every guest belongs to an is_pinned=True elder/wc household!)
    for i in range(1, 5):
        tid = f"T{i:02d}"
        sur1 = next_sur()
        sur2 = next_sur()
        b.add_household(
            f"{sur1} VIP Wheelchair Anchor",
            sur1,
            [
                {"table_id": tid, "n_guests": 2, "n_elders": 1, "has_wheelchair": True, "is_atomic": True},
                {"table_id": tid, "n_guests": 3, "n_elders": 2},
            ],
            is_pinned=True,
            is_flex=False,
        )
        b.add_household(
            f"{sur2} VIP Elders",
            sur2,
            [{"table_id": tid, "n_guests": 4, "n_elders": 2}],
            is_pinned=True,
            is_flex=False,
        )

    # T05..T06 (HEATED non-accessible): packed 100% with elders
    for i in range(5, 7):
        tid = f"T{i:02d}"
        for n_g in (5, 5):
            sur = next_sur()
            b.add_household(
                f"{sur} Elders",
                sur,
                [{"table_id": tid, "n_guests": n_g, "n_elders": 3}],
                is_pinned=True,
                is_flex=False,
            )
```

Observed empirical summary across seeds `42, 101, 202, 303`:

```text
nri_ballroom_400  seed=42:  status=SOLVED,     qr_moved=12, base_aligned=193, qr_valid=True  (wc=10, eld=33, excl=17)
nri_ballroom_400  seed=101: status=SOLVED,     qr_moved=12, base_aligned=195, qr_valid=True  (wc=10, eld=33, excl=16)
nri_ballroom_400  seed=202: status=SOLVED,     qr_moved=12, base_aligned=205, qr_valid=True  (wc=9,  eld=33, excl=17)
nri_ballroom_400  seed=303: status=SOLVED,     qr_moved=12, base_aligned=211, qr_valid=True  (wc=8,  eld=31, excl=16)
destination_240   seed=42:  status=SOLVED,     qr_moved=17, base_aligned=119, qr_valid=True  (wc=0,  eld=16, excl=10)
destination_240   seed=101: status=SOLVED,     qr_moved=17, base_aligned=119, qr_valid=True  (wc=0,  eld=16, excl=10)
destination_240   seed=202: status=SOLVED,     qr_moved=21, base_aligned=120, qr_valid=True  (wc=0,  eld=16, excl=10)
destination_240   seed=303: status=SOLVED,     qr_moved=11, base_aligned=125, qr_valid=True  (wc=0,  eld=16, excl=10)
unsolvable_overl. seed=42..303: status=UNSOLVABLE, qr_moved=0, base_aligned=22, qr_valid=False (wc=4, eld=32, excl=4)
```

---

## 4. Raw Verification & Stress-Test Outputs

### 4.1 `python tools/gate.py`

```text
=== [1/3] Contract Schema Check ===
[PASS] contract\fixtures\change_late_rsvp.json (DisruptionRequest)
[PASS] contract\fixtures\result_blocker.json (RepairResponse)
[PASS] contract\fixtures\result_v2.json (RepairResponse)
[PASS] contract\fixtures\venue_v1.json (VenueState)
=== [2/3] Validator Isolation AST Check ===
[PASS] engine/validator.py has zero imports referencing solver or baseline.
=== [3/3] Unit Tests (unittest discover) ===
test_causal_audit_order_evacuation_before_reuse (test_bench.TestBenchAndPipeline.test_causal_audit_order_evacuation_before_reuse) ... ok
test_destination_240_3_seed_benchmark (test_bench.TestBenchAndPipeline.test_destination_240_3_seed_benchmark) ... ok
test_nri_400_3_seed_benchmark (test_bench.TestBenchAndPipeline.test_nri_400_3_seed_benchmark) ... ok
test_presets_helper (test_bench.TestBenchAndPipeline.test_presets_helper) ... ok
test_unsolvable_preset_pipeline_schema_valid (test_bench.TestBenchAndPipeline.test_unsolvable_preset_pipeline_schema_valid) ... ok
test_destination_240_heater_failure (test_solver.TestQuietRepairSolver.test_destination_240_heater_failure) ... ok
test_level_0_direct_fit (test_solver.TestQuietRepairSolver.test_level_0_direct_fit) ... ok
test_level_1_eviction_on_golden_fixture (test_solver.TestQuietRepairSolver.test_level_1_eviction_on_golden_fixture) ... ok
test_level_2_two_hop_ejection_chain (test_solver.TestQuietRepairSolver.test_level_2_two_hop_ejection_chain) ... ok
test_level_3_controlled_split_preserves_atomic (test_solver.TestQuietRepairSolver.test_level_3_controlled_split_preserves_atomic) ... ok
test_level_4_unsolvable_blocker_and_real_override (test_solver.TestQuietRepairSolver.test_level_4_unsolvable_blocker_and_real_override) ... ok
test_nri_400_seed_42_quiet_repair (test_solver.TestQuietRepairSolver.test_nri_400_seed_42_quiet_repair) ... ok
test_adversarial_mutations_8_of_8 (test_validator.TestValidatorAndSlice1.test_adversarial_mutations_8_of_8) ... ok
test_destination_240_and_unsolvable_valid_and_schema_compliant (test_validator.TestValidatorAndSlice1.test_destination_240_and_unsolvable_valid_and_schema_compliant) ... ok
test_golden_fixture_result_v2_valid (test_validator.TestValidatorAndSlice1.test_golden_fixture_result_v2_valid) ... ok
test_golden_fixture_v1_valid (test_validator.TestValidatorAndSlice1.test_golden_fixture_v1_valid) ... ok
test_h1_capacity_catches_lied_seat_equiv (test_validator.TestValidatorAndSlice1.test_h1_capacity_catches_lied_seat_equiv) ... ok
test_hungarian_symmetry_invariance (test_validator.TestValidatorAndSlice1.test_hungarian_symmetry_invariance) ... ok
test_seed_42_nri_400_valid_saturated_and_schema_compliant (test_validator.TestValidatorAndSlice1.test_seed_42_nri_400_valid_saturated_and_schema_compliant) ... ok
test_validator_has_no_solver_imports (test_validator.TestValidatorAndSlice1.test_validator_has_no_solver_imports) ... ok

----------------------------------------------------------------------
Ran 20 tests in 0.658s

OK

=== GATE SUMMARY ===
Contract Check:      PASS
Validator Isolation: PASS
Unit Tests:          PASS
OVERALL GATE:        PASS
```

### 4.2 `python -m tests.test_bench --report` & `tests/benchmark_results.json`

Raw stdout from `python -m tests.test_bench --report`:

```text
Scenario | Seed | Quiet Repair (moved / ms / cohesion%) | Aligned Full Re-Solve (raw -> aligned moved / ms / cohesion%) | Reduction Ratio | Valid
-------------------------------------------------------------------------------------------------------------------------------------------------
nri_ballroom_400 | 42   | 12 / 7ms / 100.0%                     | 364 -> 193 / 27ms / 100.0%                                  |  16.08x | True
nri_ballroom_400 | 101  | 12 / 6ms / 100.0%                     | 367 -> 195 / 27ms / 100.0%                                  |  16.25x | True
nri_ballroom_400 | 202  | 12 / 7ms / 100.0%                     | 365 -> 205 / 28ms / 100.0%                                  |  17.08x | True
destination_240  | 42   | 17 / 5ms / 100.0%                     | 215 -> 119 / 11ms / 100.0%                                  |   7.00x | True
destination_240  | 101  | 17 / 5ms / 100.0%                     | 215 -> 119 / 11ms / 100.0%                                  |   7.00x | True
destination_240  | 202  | 21 / 5ms / 100.0%                     | 230 -> 120 / 11ms / 100.0%                                  |   5.71x | True

Saved benchmark results to C:\Users\prajp\Downloads\semester_6\shaadi_seating_planner\tests\benchmark_results.json
```

Full contents of `tests/benchmark_results.json` produced by the fresh run above (note: `tests/benchmark_results.json` is tracked in git; after capturing the fresh contents below, `git checkout -- tests/benchmark_results.json` was run so zero tracked files remain modified — the committed `HEAD` version differs only by `solve_ms` timings of 1–5ms):

```json
{
  "results": [
    {
      "scenario": "nri_ballroom_400",
      "seed": 42,
      "quiet_repair": {
        "status": "SOLVED",
        "moved_guests": 12,
        "solve_ms": 7,
        "cohesion_pct": 100.0,
        "elder_heated_pct": 82.86,
        "is_valid": true
      },
      "aligned_full_resolve": {
        "status": "SOLVED",
        "raw_moved_guests": 364,
        "aligned_moved_guests": 193,
        "solve_ms": 27,
        "cohesion_pct": 100.0,
        "elder_heated_pct": 91.43,
        "is_valid": true
      },
      "naive_manual_repair": {
        "status": "SOLVED",
        "moved_guests": 12,
        "solve_ms": 5
      },
      "reduction_ratio": 16.08,
      "valid": true
    },
    {
      "scenario": "nri_ballroom_400",
      "seed": 101,
      "quiet_repair": {
        "status": "SOLVED",
        "moved_guests": 12,
        "solve_ms": 6,
        "cohesion_pct": 100.0,
        "elder_heated_pct": 82.86,
        "is_valid": true
      },
      "aligned_full_resolve": {
        "status": "SOLVED",
        "raw_moved_guests": 367,
        "aligned_moved_guests": 195,
        "solve_ms": 27,
        "cohesion_pct": 100.0,
        "elder_heated_pct": 91.43,
        "is_valid": true
      },
      "naive_manual_repair": {
        "status": "SOLVED",
        "moved_guests": 12,
        "solve_ms": 5
      },
      "reduction_ratio": 16.25,
      "valid": true
    },
    {
      "scenario": "nri_ballroom_400",
      "seed": 202,
      "quiet_repair": {
        "status": "SOLVED",
        "moved_guests": 12,
        "solve_ms": 7,
        "cohesion_pct": 100.0,
        "elder_heated_pct": 82.86,
        "is_valid": true
      },
      "aligned_full_resolve": {
        "status": "SOLVED",
        "raw_moved_guests": 365,
        "aligned_moved_guests": 205,
        "solve_ms": 28,
        "cohesion_pct": 100.0,
        "elder_heated_pct": 94.29,
        "is_valid": true
      },
      "naive_manual_repair": {
        "status": "SOLVED",
        "moved_guests": 12,
        "solve_ms": 5
      },
      "reduction_ratio": 17.08,
      "valid": true
    },
    {
      "scenario": "destination_240",
      "seed": 42,
      "quiet_repair": {
        "status": "SOLVED",
        "moved_guests": 17,
        "solve_ms": 5,
        "cohesion_pct": 100.0,
        "elder_heated_pct": 100.0,
        "is_valid": true
      },
      "aligned_full_resolve": {
        "status": "SOLVED",
        "raw_moved_guests": 215,
        "aligned_moved_guests": 119,
        "solve_ms": 11,
        "cohesion_pct": 100.0,
        "elder_heated_pct": 100.0,
        "is_valid": true
      },
      "naive_manual_repair": {
        "status": "SOLVED",
        "moved_guests": 18,
        "solve_ms": 3
      },
      "reduction_ratio": 7.0,
      "valid": true
    },
    {
      "scenario": "destination_240",
      "seed": 101,
      "quiet_repair": {
        "status": "SOLVED",
        "moved_guests": 17,
        "solve_ms": 5,
        "cohesion_pct": 100.0,
        "elder_heated_pct": 100.0,
        "is_valid": true
      },
      "aligned_full_resolve": {
        "status": "SOLVED",
        "raw_moved_guests": 215,
        "aligned_moved_guests": 119,
        "solve_ms": 11,
        "cohesion_pct": 100.0,
        "elder_heated_pct": 100.0,
        "is_valid": true
      },
      "naive_manual_repair": {
        "status": "SOLVED",
        "moved_guests": 18,
        "solve_ms": 3
      },
      "reduction_ratio": 7.0,
      "valid": true
    },
    {
      "scenario": "destination_240",
      "seed": 202,
      "quiet_repair": {
        "status": "SOLVED",
        "moved_guests": 21,
        "solve_ms": 5,
        "cohesion_pct": 100.0,
        "elder_heated_pct": 100.0,
        "is_valid": true
      },
      "aligned_full_resolve": {
        "status": "SOLVED",
        "raw_moved_guests": 230,
        "aligned_moved_guests": 120,
        "solve_ms": 11,
        "cohesion_pct": 100.0,
        "elder_heated_pct": 100.0,
        "is_valid": true
      },
      "naive_manual_repair": {
        "status": "SOLVED",
        "moved_guests": 17,
        "solve_ms": 2
      },
      "reduction_ratio": 5.71,
      "valid": true
    }
  ]
}
```

### 4.3 Read-Only Python Inspection Script Output

```text
=== 1. nri_ballroom_400 across seeds 42, 101, 202 ===

--- nri_ballroom_400 (seed=42) ---
Quiet Repair: {"status": "SOLVED", "is_valid": true, "hard_violations": [], "soft_metrics": {"moved_guests": 12, "moved_units": 3, "disrupted_households": 3, "flex_seats_used": 8, "elder_warm_satisfaction": 0.8286}, "summary": "Valid repair: 0 H1-H6 violations; 12 existing guests moved (3 unit(s))."}
Aligned Full Re-Solve: {"status": "SOLVED", "is_valid": true, "hard_violations": [], "soft_metrics": {"moved_guests": 193, "moved_units": 57, "disrupted_households": 57, "flex_seats_used": 4, "elder_warm_satisfaction": 0.9143}, "summary": "Valid repair: 0 H1-H6 violations; 193 existing guests moved (57 unit(s))."}
Naive Manual Repair: {"status": "SOLVED", "solve_ms": 5, "is_valid": true, "hard_violations": [], "raw_moved_guests": 12, "aligned_moved_guests": 12, "summary": "Valid repair: 0 H1-H6 violations; 12 existing guests moved (3 unit(s))."}
Audit Trail Sentences:
  [AUD_001] (TPL_ACTIVATE_FLEX / EVICT_FLEX_FOR_PRIORITY): Moved flex unit Bansal Youth Flex (U_011, 3 guests) from Mandap Heated 4 (T04) to Youth Overflow Flex 1 (T43) to open priority seats for Kapoor Family.
  [AUD_002] (TPL_SPLIT_FEUD_PAIR / FEUD_SEPARATION_RELOCATE): Relocated lower-cost unit Mehra Family (U_014, 5 guests) from Mandap Heated 5 (T05) to Youth Overflow Flex 1 (T43) to resolve Uncle Verma vs Uncle Mehra - heated table feud.
  [AUD_003] (TPL_RELOCATE_NON_ELDER / EVICT_STANDARD_FOR_PRIORITY): Relocated Bhatia Friends (U_012, 4 guests) from Mandap Heated 4 (T04) to Mandap Heated 5 (T05) to free priority capacity for Kapoor Family.
  [AUD_004] (TPL_SEAT_NEW_UNIT / SEATED_AFTER_EVICTION): Seated Kapoor Family (U_KAPOOR_1, 2 guests, 3 seat-equiv) at Mandap Heated 4 (T04) in priority seats freed by relocation.
  [AUD_005] (TPL_SEAT_NEW_UNIT / SEATED_AFTER_EVICTION): Seated Kapoor Family (U_KAPOOR_2, 4 guests, 4 seat-equiv) at Mandap Heated 4 (T04) in priority seats freed by relocation.

--- nri_ballroom_400 (seed=101) ---
Quiet Repair: {"status": "SOLVED", "is_valid": true, "hard_violations": [], "soft_metrics": {"moved_guests": 12, "moved_units": 3, "disrupted_households": 3, "flex_seats_used": 8, "elder_warm_satisfaction": 0.8286}, "summary": "Valid repair: 0 H1-H6 violations; 12 existing guests moved (3 unit(s))."}
Aligned Full Re-Solve: {"status": "SOLVED", "is_valid": true, "hard_violations": [], "soft_metrics": {"moved_guests": 195, "moved_units": 55, "disrupted_households": 55, "flex_seats_used": 9, "elder_warm_satisfaction": 0.9143}, "summary": "Valid repair: 0 H1-H6 violations; 195 existing guests moved (55 unit(s))."}
Naive Manual Repair: {"status": "SOLVED", "solve_ms": 5, "is_valid": true, "hard_violations": [], "raw_moved_guests": 12, "aligned_moved_guests": 12, "summary": "Valid repair: 0 H1-H6 violations; 12 existing guests moved (3 unit(s))."}
Audit Trail Sentences:
  [AUD_001] (TPL_ACTIVATE_FLEX / EVICT_FLEX_FOR_PRIORITY): Moved flex unit Bansal Youth Flex (U_011, 3 guests) from Mandap Heated 4 (T04) to Youth Overflow Flex 1 (T43) to open priority seats for Kapoor Family.
  [AUD_002] (TPL_SPLIT_FEUD_PAIR / FEUD_SEPARATION_RELOCATE): Relocated lower-cost unit Mehra Family (U_014, 5 guests) from Mandap Heated 5 (T05) to Youth Overflow Flex 1 (T43) to resolve Uncle Verma vs Uncle Mehra - heated table feud.
  [AUD_003] (TPL_RELOCATE_NON_ELDER / EVICT_STANDARD_FOR_PRIORITY): Relocated Bhatia Friends (U_012, 4 guests) from Mandap Heated 4 (T04) to Mandap Heated 5 (T05) to free priority capacity for Kapoor Family.
  [AUD_004] (TPL_SEAT_NEW_UNIT / SEATED_AFTER_EVICTION): Seated Kapoor Family (U_KAPOOR_1, 2 guests, 3 seat-equiv) at Mandap Heated 4 (T04) in priority seats freed by relocation.
  [AUD_005] (TPL_SEAT_NEW_UNIT / SEATED_AFTER_EVICTION): Seated Kapoor Family (U_KAPOOR_2, 4 guests, 4 seat-equiv) at Mandap Heated 4 (T04) in priority seats freed by relocation.

--- nri_ballroom_400 (seed=202) ---
Quiet Repair: {"status": "SOLVED", "is_valid": true, "hard_violations": [], "soft_metrics": {"moved_guests": 12, "moved_units": 3, "disrupted_households": 3, "flex_seats_used": 8, "elder_warm_satisfaction": 0.8286}, "summary": "Valid repair: 0 H1-H6 violations; 12 existing guests moved (3 unit(s))."}
Aligned Full Re-Solve: {"status": "SOLVED", "is_valid": true, "hard_violations": [], "soft_metrics": {"moved_guests": 205, "moved_units": 61, "disrupted_households": 61, "flex_seats_used": 12, "elder_warm_satisfaction": 0.9429}, "summary": "Valid repair: 0 H1-H6 violations; 205 existing guests moved (61 unit(s))."}
Naive Manual Repair: {"status": "SOLVED", "solve_ms": 5, "is_valid": true, "hard_violations": [], "raw_moved_guests": 12, "aligned_moved_guests": 12, "summary": "Valid repair: 0 H1-H6 violations; 12 existing guests moved (3 unit(s))."}
Audit Trail Sentences:
  [AUD_001] (TPL_ACTIVATE_FLEX / EVICT_FLEX_FOR_PRIORITY): Moved flex unit Bansal Youth Flex (U_011, 3 guests) from Mandap Heated 4 (T04) to Youth Overflow Flex 1 (T43) to open priority seats for Kapoor Family.
  [AUD_002] (TPL_SPLIT_FEUD_PAIR / FEUD_SEPARATION_RELOCATE): Relocated lower-cost unit Mehra Family (U_014, 5 guests) from Mandap Heated 5 (T05) to Youth Overflow Flex 1 (T43) to resolve Uncle Verma vs Uncle Mehra - heated table feud.
  [AUD_003] (TPL_RELOCATE_NON_ELDER / EVICT_STANDARD_FOR_PRIORITY): Relocated Bhatia Friends (U_012, 4 guests) from Mandap Heated 4 (T04) to Mandap Heated 5 (T05) to free priority capacity for Kapoor Family.
  [AUD_004] (TPL_SEAT_NEW_UNIT / SEATED_AFTER_EVICTION): Seated Kapoor Family (U_KAPOOR_1, 2 guests, 3 seat-equiv) at Mandap Heated 4 (T04) in priority seats freed by relocation.
  [AUD_005] (TPL_SEAT_NEW_UNIT / SEATED_AFTER_EVICTION): Seated Kapoor Family (U_KAPOOR_2, 4 guests, 4 seat-equiv) at Mandap Heated 4 (T04) in priority seats freed by relocation.

=== 2. destination_240 (seed=42) ===
Quiet Repair: {"status": "SOLVED", "is_valid": true, "hard_violations": [], "soft_metrics": {"moved_guests": 17, "moved_units": 4, "disrupted_households": 4, "flex_seats_used": 10, "elder_warm_satisfaction": 1.0}, "summary": "Valid repair: 0 H1-H6 violations; 17 existing guests moved (4 unit(s))."}
Aligned Full Re-Solve: {"is_valid": true, "soft_metrics": {"moved_guests": 119, "moved_units": 34, "disrupted_households": 34, "flex_seats_used": 4, "elder_warm_satisfaction": 1.0}, "summary": "Valid repair: 0 H1-H6 violations; 119 existing guests moved (34 unit(s))."}
Audit Trail Sentences:
  [AUD_001] (TPL_ACTIVATE_FLEX / EVICT_FLEX_FOR_PRIORITY): Moved flex unit Mukherjee Family (U_012, 5 guests) from Terrace Heater 5 (T05) to Cousins Flex 1 (T25) to open priority seats for Mittal Family.
  [AUD_002] (TPL_RELOCATE_NON_ELDER / HEATER_FAILURE_EVACUATION): Evacuated elder/caregiver unit Mittal Family (U_015, 4 guests) from draughty Terrace Heater 7 (T07) to Terrace Heater 5 (T05).
  [AUD_003] (TPL_ACTIVATE_FLEX / EVICT_FLEX_FOR_PRIORITY): Moved flex unit Chatterjee Family (U_002, 5 guests) from Terrace Heater 1 (T01) to Cousins Flex 1 (T25) to open priority seats for Malhotra Family.
  [AUD_004] (TPL_RELOCATE_NON_ELDER / HEATER_FAILURE_EVACUATION): Evacuated elder/caregiver unit Malhotra Family (U_017, 3 guests) from draughty Terrace Heater 8 (T08) to Terrace Heater 1 (T01).

=== 3. unsolvable_overload (seed=42) ===
Status: UNSOLVABLE
Blocker Diagnostics JSON:
{
  "reason_summary": "Blocked unit Singhal Elder Wheelchair Pair (U_OVERLOAD_1, 3 seats, 1 wheelchair) could not be placed: HEATED + ACCESSIBLE tables (T01, T02, T03, T04) hold 40 pinned VIP seats and 40 elder/wheelchair seats with only 0 free and 0 movable seats.",
  "blocking_constraints": [
    {
      "code": "H3",
      "description": "HEATED + ACCESSIBLE zone lacks 3 seat(s) and 1 wheelchair slot(s) for Singhal Elder Wheelchair Pair under strict H1-H6 rules.",
      "deficit_seats": 3,
      "deficit_wheelchair_slots": 1,
      "affected_table_ids": [
        "T01",
        "T02",
        "T03",
        "T04"
      ]
    }
  ],
  "override_previews": [
    {
      "override_key": "allow_main_hall_elder",
      "label": "Allow Elders in Main Hall",
      "description": "Permits elder units to sit at accessible Main Hall tables when HEATED tables are full.",
      "predicted_status": "SOLVED",
      "estimated_moved_guests": 4,
      "tradeoff_summary": "Resolves blockage via L1; seats Singhal Elder Wheelchair Pair while relocating 4 existing guest(s)."
    },
    {
      "override_key": "allow_unpin_non_elder",
      "label": "Allow Unpinning Non-Elder VIPs",
      "description": "Allows non-elder, non-wheelchair pinned VIP households to relocate from saturated zones.",
      "predicted_status": "UNSOLVABLE",
      "estimated_moved_guests": 0,
      "tradeoff_summary": "Still UNSOLVABLE with allow_unpin_non_elder=True: remaining H1-H6 constraints still block Singhal Elder Wheelchair Pair (3 seats, 1 wheelchair)."
    },
    {
      "override_key": "activate_flex_accessible",
      "label": "Activate Flex Accessible Table",
      "description": "Converts overflow flex tables into wheelchair-accessible tables with 1 wheelchair slot.",
      "predicted_status": "UNSOLVABLE",
      "estimated_moved_guests": 0,
      "tradeoff_summary": "Still UNSOLVABLE with activate_flex_accessible=True: remaining H1-H6 constraints still block Singhal Elder Wheelchair Pair (3 seats, 1 wheelchair)."
    }
  ]
}

--- Re-run execute_repair_pipeline with allow_main_hall_elder=True ---
{
  "status": "SOLVED",
  "is_valid": true,
  "hard_violations": [],
  "soft_metrics": {
    "moved_guests": 4,
    "moved_units": 1,
    "disrupted_households": 1,
    "flex_seats_used": 4,
    "elder_warm_satisfaction": 0.9697
  },
  "baseline_valid": true,
  "baseline_moved_aligned": 22,
  "audit_trail": [
    "Relocated Singhal Family (U_017, 4 guests) from Grand Hall 1 (T07) to Overflow Flex (T12) to free priority capacity for Singhal Elder Wheelchair Pair.",
    "Seated Singhal Elder Wheelchair Pair (U_OVERLOAD_1, 2 guests, 3 seat-equiv) at Grand Hall 1 (T07) in priority seats freed by relocation."
  ]
}

=== 4. CANCEL_HOUSEHOLD probe (dropping table below 4 guests) ===
CANCEL_HOUSEHOLD probe result: {
  "status": "SOLVED",
  "is_valid": true,
  "hard_violations": [],
  "soft_metrics": {
    "moved_guests": 0,
    "moved_units": 0,
    "disrupted_households": 0,
    "flex_seats_used": 0,
    "elder_warm_satisfaction": 1.0
  },
  "remaining_H2_table": "T1",
  "audit_trail": [
    {
      "card_id": "AUD_001",
      "template_id": "TPL_CANCEL_HOUSEHOLD",
      "title": "Removed cancelled Sharma Cancelled from Main Hall 1",
      "summary": "Removed cancelled household Sharma Cancelled (U1, 4 guests) from Main Hall 1 (T1).",
      "reason_code": "CANCEL_HOUSEHOLD",
      "affected_unit_ids": [
        "U1"
      ],
      "from_table_id": "T1",
      "to_table_id": null,
      "guest_delta": -4
    }
  ],
  "usher_change_sheet": [
    {
      "unit_id": "U1",
      "household_name": "Sharma Cancelled",
      "guest_names": [
        "Aarav One",
        "Diya One",
        "Kabir One",
        "Meera One"
      ],
      "guest_count": 4,
      "seat_equiv": 4,
      "from_table_id": "T1",
      "from_table_label": "Main Hall 1",
      "to_table_id": null,
      "to_table_label": null,
      "action": "REMOVE",
      "notes": "Removed cancelled household Sharma Cancelled (U1, 4 guests) from Main Hall 1 (T1)."
    }
  ],
  "pipeline_valid": true
}
```

Additional probe on `destination_240` (`seed=202`) for `naive_manual_repair` validity (referenced in Section 5):

```text
dest_240 seed=202 naive: SOLVED True 15 []
```

---

## 5. Honest Self-Audit (Where Could a Technical Judge Poke Holes?)

1. **Hardcoded / Templated Front Tables in `venue_gen.py` (`nri_ballroom_400` and `unsolvable_overload`)**
   - In `generate_nri_ballroom_400`, tables `T01..T05` have hardcoded unit counts and roles (`T04` always has `Kulkarni 2 wc + Bansal 3 flex + Bhatia 4 standard`; `T05` always has `Verma 5/4 + Mehra 5`; `T43` is always empty flex). As seen in Section 4.3, Quiet Repair produces **verbatim identical** 12-guest moves and identical 5 audit cards across seeds `42`, `101`, `202` (and `12` moved in `303`), while only background tables `T06..T42` randomize (causing baseline aligned moves to vary 193/195/205/211). `generate_unsolvable_overload` likewise fixes every table's unit sizes and varies only names and 4 exclusions. Only `generate_destination_240` meaningfully varies the disrupted zone's unit sizes across seeds (`17, 17, 21, 11`).

2. **Policy Asymmetry Across `solver.py`, `baseline.py`, and `validator.py` on Elders in `MAIN_HALL`**
   - `validator.py` (L253–L271) only enforces `ENTRANCE_DRAUGHTY` as hard `H3`; elders in `MAIN_HALL` are valid and only reduce the soft metric `elder_warm_satisfaction`.
   - `baseline.py` (`solve_quality_baseline`, L217) follows `validator.py`: it allows elders in `MAIN_HALL` with a `+80.0` soft penalty even when `allow_main_hall_elder=False` (achieving 91.43%–94.29% `elder_heated_pct` on `nri_ballroom_400`).
   - `solver.py` (`can_place_unit` L321, `_try_level_1_eviction` L630, `_try_level_2_two_hop` L744, `_try_whole_household_single_table` L982) treats `t["zone"] != ZONE_HEATED` as a **hard block** unless `allow_main_hall_elder=True`. Consequently, `require_heated_for_elders=False` is never passed anywhere in `solver.py`, and `SOFT_WEIGHTS["elder_main_hall"]` (4.0) is dead weight whenever `allow_main_hall_elder=False`.

3. **Latent Destination Collision Bug in `_try_level_2_two_hop` (`engine/solver.py` L829–L849)**
   - When a 2-unit eviction (`k = 2`) is selected on `t_target` (`e1` plus `others`), `_try_level_2_two_hop` calls `_find_direct_destinations_for_subset(ctx, others, excluded_tids={t_target})` and then `_find_direct_destinations_for_subset(ctx, e2_units, excluded_tids={t_target, t_mid})` **without passing `others`' tentative table loads/exclusions into the `e2_units` check**. While `t_mid` collision is explicitly guarded (L840), both `others` and `e2_units` can independently select the same third slack table `t_dest` and exceed its capacity, wheelchair slots, or exclusions if `t_dest` lacks room for both. Additionally, `solver.py` does not call `validate_plan` internally before returning `SOLVED` (relying on `pipeline.py`).

4. **`naive_manual_repair` Parity / Outperformance on Two Presets & Heuristic Truncation in `solver.py`**
   - On `nri_ballroom_400` (`42, 101, 202`), `naive_manual_repair` ties Quiet Repair at `12` moved guests (though `naive_manual_repair` omits `H5` caregiver checks and policy overrides). More strikingly, on `destination_240` seed `202`, `naive_manual_repair` actually finds a **valid** (`is_valid=True`, 0 violations) repair with `15` aligned (`17` raw) moved guests versus Quiet Repair's `21` moved guests, because Quiet Repair's per-unit greedy L0–L2 escalation picks a higher-guest-count evacuation path under `SOFT_WEIGHTS` (`open_flex_table`, `move_flex_guest`, `underfilled_table`).
   - `solver.py` also truncates eviction candidates (`movable_uids[:8]`, `cand_target[:6]`, `ev_sets[:15]`, `mid_candidates[:8]`), limits eviction depth to 2 hops and 3 units per hop, and marks *all* elder/wheelchair units non-evictable (`is_evictable`, L252), meaning a valid solution requiring moving an unpinned elder to another `HEATED` table or a 3-hop chain will falsely report `UNSOLVABLE`.

5. **Untested `CANCEL_HOUSEHOLD` and Multi-Disruption Edge Cases**
   - None of `tests/test_solver.py`, `tests/test_validator.py`, or `tests/test_bench.py` exercise `CANCEL_HOUSEHOLD` or multi-disruption edge cases (e.g., `ADD_EXCLUSION` targeting a guest in a concurrent `ADD_HOUSEHOLD`, or `CANCEL_HOUSEHOLD` + `ADD_EXCLUSION` on the same household).
   - While our Section 4.3 probe confirms `CANCEL_HOUSEHOLD` passes `GUEST_CONSERVATION` and `AUDIT_COMPLETENESS`, two gaps exist:
     1. `solver.py` never consolidates tables left underfilled (`< 4` guests) after a cancellation (the remaining 2-guest household `H2` stayed on `T1` despite `UNDERFILLED_TABLE_THRESHOLD = 4`).
     2. `apply_disruptions_metadata` (`engine/model.py` L117–L137) deletes the cancelled household's guests from `state["guests"]` and `state["exclusions"]`, but does **not** clear dangling `caregiver_id` pointers if a guest in another household depended on a cancelled guest—which would cause an unrecoverable `H5_CAREGIVER` failure in `validator.py`.

6. **Monolithic `solver.py` (1,634 Lines) & Minor Structural Assumptions**
   - `engine/solver.py` is 1,634 lines in a single file mixing state indexing, L0–L3 search, causal graph topological sorting, audit generation, and L4 dry-run simulation.
   - `placement_delta_cost` (L420) checks `self.v1_guest_table.get(gids[0])`, assuming all guests in a unit shared the same `v1` table; `changesheet.py` (L62) makes a similar fallback assumption (`v1_tids[0]`).
   - `pipeline.py` (L52) hardcodes `seed=42` when invoking `solve_quality_baseline`, so baseline comparison in production always uses seed 42 rather than a request-derived seed.
