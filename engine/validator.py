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
    allow_flex_acc = bool(eff_overrides.get("activate_flex_accessible", False))

    # 1. GUEST_CONSERVATION & structural integrity (including H1_TABLE_TAMPER)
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

    for tid in sorted(expected_tables.keys()):
        if tid not in v2_tables:
            continue
        exp_t = expected_tables[tid]
        cand_t = v2_tables[tid]
        is_flex_exempt = allow_flex_acc and bool(exp_t.get("is_flex_table", False))
        tampered_attrs: list[str] = []
        for attr in ("capacity", "is_accessible", "max_wheelchairs", "is_flex_table", "zone"):
            if is_flex_exempt and attr in ("is_accessible", "max_wheelchairs"):
                continue
            if cand_t.get(attr) != exp_t.get(attr):
                tampered_attrs.append(attr)
        if tampered_attrs:
            violations.append(
                {
                    "code": "H1",
                    "message": (
                        f"[H1_TABLE_TAMPER] Table {tid} mutated immutable attribute(s) "
                        f"{tampered_attrs} vs expected venue."
                    ),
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
                elif tid not in expected_tables:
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
    # Read all table attributes exclusively from expected_tables (never trust candidate v2_tables).
    table_seat_equiv: dict[str, int] = {tid: 0 for tid in expected_tables}
    table_wheelchairs: dict[str, int] = {tid: 0 for tid in expected_tables}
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

            if tid is None or tid not in expected_tables:
                continue
            table_seat_equiv[tid] += computed_unit_seats
            if expected_tables[tid].get("is_flex_table"):
                flex_seats_used += computed_unit_seats
            for gid in gids:
                gobj = expected_guests.get(gid) or v2_guests.get(gid) or {}
                if gobj.get("is_wheelchair"):
                    table_wheelchairs[tid] += 1

    # 2. H1_CAPACITY & H1_WHEELCHAIR_CAP
    for tid in sorted(expected_tables.keys()):
        table = expected_tables[tid]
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
        if tid is None or tid not in expected_tables:
            if gobj.get("is_elder"):
                total_elders += 1
            continue
        table = expected_tables[tid]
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
