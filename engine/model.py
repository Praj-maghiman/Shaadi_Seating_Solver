"""Shared domain constants and immutable state helpers for Shaadi Seating Solver."""

from __future__ import annotations

import copy
from typing import Any

# Table zones
ZONE_HEATED = "HEATED"
ZONE_MAIN_HALL = "MAIN_HALL"
ZONE_ENTRANCE_DRAUGHTY = "ENTRANCE_DRAUGHTY"
ZONES = (ZONE_HEATED, ZONE_MAIN_HALL, ZONE_ENTRANCE_DRAUGHTY)

# Disruption types
DISRUPTION_ADD_HOUSEHOLD = "ADD_HOUSEHOLD"
DISRUPTION_ADD_EXCLUSION = "ADD_EXCLUSION"
DISRUPTION_DOWNGRADE_TABLE_ZONE = "DOWNGRADE_TABLE_ZONE"
DISRUPTION_CANCEL_HOUSEHOLD = "CANCEL_HOUSEHOLD"
DISRUPTION_TYPES = (
    DISRUPTION_ADD_HOUSEHOLD,
    DISRUPTION_ADD_EXCLUSION,
    DISRUPTION_DOWNGRADE_TABLE_ZONE,
    DISRUPTION_CANCEL_HOUSEHOLD,
)

# Policy override keys
OVERRIDE_ALLOW_MAIN_HALL_ELDER = "allow_main_hall_elder"
OVERRIDE_ALLOW_UNPIN_NON_ELDER = "allow_unpin_non_elder"
OVERRIDE_ACTIVATE_FLEX_ACCESSIBLE = "activate_flex_accessible"
OVERRIDE_KEYS = (
    OVERRIDE_ALLOW_MAIN_HALL_ELDER,
    OVERRIDE_ALLOW_UNPIN_NON_ELDER,
    OVERRIDE_ACTIVATE_FLEX_ACCESSIBLE,
)

DEFAULT_OVERRIDES: dict[str, bool] = {
    OVERRIDE_ALLOW_MAIN_HALL_ELDER: False,
    OVERRIDE_ALLOW_UNPIN_NON_ELDER: False,
    OVERRIDE_ACTIVATE_FLEX_ACCESSIBLE: False,
}

# Soft-cost objective weights J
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

# Audit template IDs
TPL_RELOCATE_NON_ELDER = "TPL_RELOCATE_NON_ELDER"
TPL_SEAT_NEW_UNIT = "TPL_SEAT_NEW_UNIT"
TPL_SPLIT_FEUD_PAIR = "TPL_SPLIT_FEUD_PAIR"
TPL_ACTIVATE_FLEX = "TPL_ACTIVATE_FLEX"
TPL_CANCEL_HOUSEHOLD = "TPL_CANCEL_HOUSEHOLD"


def _extract_disruption_list(disruptions: list[dict[str, Any]] | dict[str, Any] | None) -> list[dict[str, Any]]:
    if disruptions is None:
        return []
    if isinstance(disruptions, dict):
        return list(disruptions.get("disruptions", []))
    return list(disruptions)


def apply_disruptions_metadata(
    v1_state: dict[str, Any],
    disruptions: list[dict[str, Any]] | dict[str, Any] | None,
) -> dict[str, Any]:
    """Return a deep-copied state with disruption metadata applied (tables, guests, households, exclusions).

    Never mutates ``v1_state`` or ``disruptions``. New households keep their initial
    ``assigned_table_id`` values (typically ``None``) until placed by a solver.
    """
    state = copy.deepcopy(v1_state)
    disruption_list = _extract_disruption_list(disruptions)

    for item in disruption_list:
        dtype = item.get("type")
        if dtype == DISRUPTION_ADD_HOUSEHOLD:
            new_hh = copy.deepcopy(item["household"])
            new_guests = copy.deepcopy(item["guests"])
            existing_ids = {hh["household_id"] for hh in state["households"]}
            if new_hh["household_id"] in existing_ids:
                raise ValueError(f"Duplicate household_id in ADD_HOUSEHOLD: {new_hh['household_id']}")
            state["households"].append(new_hh)
            for gid, gobj in new_guests.items():
                if gid in state["guests"]:
                    raise ValueError(f"Duplicate guest_id in ADD_HOUSEHOLD: {gid}")
                state["guests"][gid] = gobj

        elif dtype == DISRUPTION_ADD_EXCLUSION:
            excl = copy.deepcopy(item["exclusion"])
            pair = tuple(sorted((excl["guest_a"], excl["guest_b"])))
            existing_pairs = {
                tuple(sorted((e["guest_a"], e["guest_b"])))
                for e in state["exclusions"]
            }
            if pair not in existing_pairs:
                state["exclusions"].append(excl)

        elif dtype == DISRUPTION_DOWNGRADE_TABLE_ZONE:
            target_tid = item["table_id"]
            new_zone = item["new_zone"]
            if new_zone not in ZONES:
                raise ValueError(f"Invalid zone in DOWNGRADE_TABLE_ZONE: {new_zone}")
            matched = False
            for table in state["tables"]:
                if table["table_id"] == target_tid:
                    table["zone"] = new_zone
                    matched = True
                    break
            if not matched:
                raise ValueError(f"Unknown table_id in DOWNGRADE_TABLE_ZONE: {target_tid}")

        elif dtype == DISRUPTION_CANCEL_HOUSEHOLD:
            target_hid = item["household_id"]
            removed_gids: set[str] = set()
            remaining_households: list[dict[str, Any]] = []
            for hh in state["households"]:
                if hh["household_id"] == target_hid:
                    for unit in hh.get("units", []):
                        removed_gids.update(unit.get("guest_ids", []))
                else:
                    remaining_households.append(hh)
            state["households"] = remaining_households

            for gid, gobj in list(state["guests"].items()):
                if gobj.get("household_id") == target_hid or gid in removed_gids:
                    removed_gids.add(gid)
                    del state["guests"][gid]

            state["exclusions"] = [
                e
                for e in state["exclusions"]
                if e["guest_a"] not in removed_gids and e["guest_b"] not in removed_gids
            ]

        else:
            raise ValueError(f"Unsupported disruption type: {dtype!r}")

    return state


def build_guest_to_table_map(state: dict[str, Any]) -> dict[str, str | None]:
    """Return mapping ``guest_id -> assigned_table_id`` from household units."""
    mapping: dict[str, str | None] = {}
    for hh in state.get("households", []):
        for unit in hh.get("units", []):
            tid = unit.get("assigned_table_id")
            for gid in unit.get("guest_ids", []):
                mapping[gid] = tid
    return mapping


def compute_table_loads(state: dict[str, Any]) -> dict[str, dict[str, int]]:
    """Compute per-table seat equivalents, guest counts, wheelchair counts, and elder counts."""
    guests = state.get("guests", {})
    loads: dict[str, dict[str, int]] = {}
    for table in state.get("tables", []):
        tid = table["table_id"]
        loads[tid] = {
            "seat_equiv": 0,
            "guest_count": 0,
            "wheelchair_count": 0,
            "elder_count": 0,
            "capacity": table["capacity"],
            "free_seats": table["capacity"],
            "max_wheelchairs": table["max_wheelchairs"],
        }

    for hh in state.get("households", []):
        for unit in hh.get("units", []):
            tid = unit.get("assigned_table_id")
            if tid is None or tid not in loads:
                continue
            entry = loads[tid]
            gids = unit.get("guest_ids", [])
            entry["seat_equiv"] += int(unit.get("seat_equiv", len(gids)))
            entry["guest_count"] += len(gids)
            entry["wheelchair_count"] += sum(
                1 for gid in gids if guests.get(gid, {}).get("is_wheelchair", False)
            )
            entry["elder_count"] += sum(
                1 for gid in gids if guests.get(gid, {}).get("is_elder", False)
            )

    for entry in loads.values():
        entry["free_seats"] = entry["capacity"] - entry["seat_equiv"]

    return loads
