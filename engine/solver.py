"""Quiet-Repair L0-L4 Escalation Solver (pure Python 3.12 stdlib)."""

from __future__ import annotations

import copy
import heapq
import itertools
import time
from typing import Any

from engine.changesheet import build_usher_change_sheet
from engine.model import (
    DEFAULT_OVERRIDES,
    DISRUPTION_CANCEL_HOUSEHOLD,
    OVERRIDE_ACTIVATE_FLEX_ACCESSIBLE,
    OVERRIDE_ALLOW_MAIN_HALL_ELDER,
    OVERRIDE_ALLOW_UNPIN_NON_ELDER,
    OVERRIDE_KEYS,
    SOFT_WEIGHTS,
    UNDERFILLED_TABLE_THRESHOLD,
    ZONE_ENTRANCE_DRAUGHTY,
    ZONE_HEATED,
    ZONE_MAIN_HALL,
    apply_disruptions_metadata,
    build_guest_to_table_map,
)
from engine.templates import (
    REASON_ACTIVATE_FLEX_OVERFLOW,
    REASON_CANCEL_HOUSEHOLD,
    REASON_CONTROLLED_HOUSEHOLD_SPLIT,
    REASON_DIRECT_FIT,
    REASON_EVICT_FLEX_FOR_PRIORITY,
    REASON_EVICT_STANDARD_FOR_PRIORITY,
    REASON_FEUD_SEPARATION_RELOCATE,
    REASON_FEUD_SEPARATION_SWAP,
    REASON_HEATER_FAILURE_EVACUATION,
    REASON_SEATED_AFTER_EVICTION,
    REASON_TWO_HOP_CASCADE,
    build_audit_card,
)

_OVERRIDE_META: dict[str, tuple[str, str]] = {
    OVERRIDE_ALLOW_MAIN_HALL_ELDER: (
        "Allow Elders in Main Hall",
        "Permits elder units to sit at accessible Main Hall tables when HEATED tables are full.",
    ),
    OVERRIDE_ALLOW_UNPIN_NON_ELDER: (
        "Allow Unpinning Non-Elder VIPs",
        "Allows non-elder, non-wheelchair pinned VIP households to relocate from saturated zones.",
    ),
    OVERRIDE_ACTIVATE_FLEX_ACCESSIBLE: (
        "Activate Flex Accessible Table",
        "Converts overflow flex tables into wheelchair-accessible tables with 1 wheelchair slot.",
    ),
}


def _merge_overrides(
    disruption_request: dict[str, Any] | list[dict[str, Any]] | None,
    overrides: dict[str, bool] | None,
) -> dict[str, bool]:
    merged = dict(DEFAULT_OVERRIDES)
    if isinstance(disruption_request, dict) and isinstance(disruption_request.get("overrides"), dict):
        for k, v in disruption_request["overrides"].items():
            merged[k] = bool(v)
    if isinstance(overrides, dict):
        for k, v in overrides.items():
            merged[k] = bool(v)
    return merged


def _compute_unit_stats(unit: dict[str, Any], guests: dict[str, dict[str, Any]]) -> tuple[int, int, bool, int]:
    """Return (seat_equiv, wheelchair_count, has_elder, elder_count) from guest flags."""
    seat_equiv = 0
    wc_count = 0
    elder_count = 0
    for gid in unit.get("guest_ids", []):
        g = guests.get(gid, {})
        is_wc = bool(g.get("is_wheelchair", False))
        seat_equiv += 2 if is_wc else 1
        if is_wc:
            wc_count += 1
        if g.get("is_elder", False):
            elder_count += 1
    return seat_equiv, wc_count, elder_count > 0, elder_count


def _normalize_state_units(state: dict[str, Any]) -> None:
    guests = state.get("guests", {})
    for hh in state.get("households", []):
        for u in hh.get("units", []):
            seat_eq, wc_cnt, has_eld, _ = _compute_unit_stats(u, guests)
            u["seat_equiv"] = seat_eq
            u["wheelchair_count"] = wc_cnt
            u["has_elder"] = has_eld


class _SolverContext:
    """Mutable working state for incremental O(1)-checked L0-L4 search."""

    def __init__(
        self,
        v1_state: dict[str, Any],
        disruption_request: dict[str, Any] | list[dict[str, Any]] | None,
        eff_overrides: dict[str, bool],
    ) -> None:
        self.v1_state = v1_state
        self.disruption_request = disruption_request
        self.overrides = eff_overrides
        self.state = apply_disruptions_metadata(v1_state, disruption_request)
        self.state["version"] = int(v1_state.get("version", 1)) + 1
        _normalize_state_units(self.state)

        self.guests: dict[str, dict[str, Any]] = self.state.get("guests", {})
        self.tables: list[dict[str, Any]] = self.state.get("tables", [])
        self.table_map: dict[str, dict[str, Any]] = {t["table_id"]: t for t in self.tables}
        self.table_labels: dict[str, str] = {t["table_id"]: t.get("label", t["table_id"]) for t in self.tables}

        self.v1_guest_table: dict[str, str | None] = build_guest_to_table_map(v1_state)
        self.v1_unit_table: dict[str, str | None] = {}
        self.v1_hh_has_elder_or_wc: dict[str, bool] = {}
        v1_guests = v1_state.get("guests", {})
        for hh in v1_state.get("households", []):
            hid = hh["household_id"]
            self.v1_hh_has_elder_or_wc[hid] = any(
                v1_guests.get(gid, {}).get("is_elder", False)
                or v1_guests.get(gid, {}).get("is_wheelchair", False)
                for u in hh.get("units", [])
                for gid in u.get("guest_ids", [])
            )
            for u in hh.get("units", []):
                self.v1_unit_table[u["unit_id"]] = u.get("assigned_table_id")

        # Track flex tables that were empty in v1
        v1_occupied: set[str] = {
            u["assigned_table_id"]
            for hh in v1_state.get("households", [])
            for u in hh.get("units", [])
            if u.get("assigned_table_id") is not None
        }
        self.empty_in_v1_flex: set[str] = {
            t["table_id"]
            for t in v1_state.get("tables", [])
            if t.get("is_flex_table") and t["table_id"] not in v1_occupied
        }

        # Map units & households
        self.unit_map: dict[str, dict[str, Any]] = {}
        self.unit_to_hh: dict[str, dict[str, Any]] = {}
        self.added_hh_ids: set[str] = set()
        for hh in self.state.get("households", []):
            hid = hh["household_id"]
            if hid not in self.v1_hh_has_elder_or_wc:
                self.added_hh_ids.add(hid)
            for u in hh.get("units", []):
                self.unit_map[u["unit_id"]] = u
                self.unit_to_hh[u["unit_id"]] = hh

        # Exclusion graph: guest_id -> set of excluded guest_ids + label map
        self.excl_adj: dict[str, set[str]] = {}
        self.excl_labels: dict[tuple[str, str], str] = {}
        for excl in self.state.get("exclusions", []):
            ga, gb = excl["guest_a"], excl["guest_b"]
            self.excl_adj.setdefault(ga, set()).add(gb)
            self.excl_adj.setdefault(gb, set()).add(ga)
            pair = (min(ga, gb), max(ga, gb))
            self.excl_labels[pair] = excl.get("label", "active seating exclusion")

        # Reverse caregiver map: caregiver_id -> set of dependent guest_ids
        self.caregiver_dependents: dict[str, set[str]] = {}
        for gid, gobj in self.guests.items():
            cid = gobj.get("caregiver_id")
            if cid:
                self.caregiver_dependents.setdefault(cid, set()).add(gid)

        # Live table state
        self.table_seats: dict[str, int] = {tid: 0 for tid in self.table_map}
        self.table_guests_cnt: dict[str, int] = {tid: 0 for tid in self.table_map}
        self.table_wc: dict[str, int] = {tid: 0 for tid in self.table_map}
        self.table_elders: dict[str, int] = {tid: 0 for tid in self.table_map}
        self.table_unit_ids: dict[str, list[str]] = {tid: [] for tid in self.table_map}
        self.table_guest_ids: dict[str, set[str]] = {tid: set() for tid in self.table_map}
        self.rebuild_loads()

        # Causal audit tracking
        self.move_records: list[dict[str, Any]] = []
        self.opened_flex_tables: set[str] = set()
        self.max_escalation_level: int = 0
        self.audit_fallback_count: int = 0
        self.unit_displace_reason: dict[str, tuple[str, str]] = {}

    def rebuild_loads(self) -> None:
        for tid in self.table_map:
            self.table_seats[tid] = 0
            self.table_guests_cnt[tid] = 0
            self.table_wc[tid] = 0
            self.table_elders[tid] = 0
            self.table_unit_ids[tid] = []
            self.table_guest_ids[tid] = set()
        for hh in self.state.get("households", []):
            for u in hh.get("units", []):
                tid = u.get("assigned_table_id")
                if tid is None or tid not in self.table_map:
                    continue
                self._add_unit_to_loads(u, tid)

    def _add_unit_to_loads(self, unit: dict[str, Any], tid: str) -> None:
        gids = unit.get("guest_ids", [])
        seat_eq, wc_cnt, _, eld_cnt = _compute_unit_stats(unit, self.guests)
        self.table_seats[tid] += seat_eq
        self.table_guests_cnt[tid] += len(gids)
        self.table_wc[tid] += wc_cnt
        self.table_elders[tid] += eld_cnt
        self.table_unit_ids[tid].append(unit["unit_id"])
        self.table_guest_ids[tid].update(gids)

    def _remove_unit_from_loads(self, unit: dict[str, Any], tid: str) -> None:
        gids = unit.get("guest_ids", [])
        seat_eq, wc_cnt, _, eld_cnt = _compute_unit_stats(unit, self.guests)
        self.table_seats[tid] -= seat_eq
        self.table_guests_cnt[tid] -= len(gids)
        self.table_wc[tid] -= wc_cnt
        self.table_elders[tid] -= eld_cnt
        uid = unit["unit_id"]
        if uid in self.table_unit_ids[tid]:
            self.table_unit_ids[tid].remove(uid)
        self.table_guest_ids[tid].difference_update(gids)

    def eff_accessible(self, tid: str) -> bool:
        t = self.table_map[tid]
        return bool(t.get("is_accessible")) or (
            bool(self.overrides.get(OVERRIDE_ACTIVATE_FLEX_ACCESSIBLE)) and bool(t.get("is_flex_table"))
        )

    def eff_max_wheelchairs(self, tid: str) -> int:
        t = self.table_map[tid]
        base = int(t.get("max_wheelchairs", 0))
        if self.overrides.get(OVERRIDE_ACTIVATE_FLEX_ACCESSIBLE) and t.get("is_flex_table"):
            return max(base, 1)
        return base

    def is_pinned_locked(self, uid: str) -> bool:
        hh = self.unit_to_hh[uid]
        if not hh.get("is_pinned", False):
            return False
        hid = hh["household_id"]
        if hid not in self.v1_hh_has_elder_or_wc:
            return False
        if self.overrides.get(OVERRIDE_ALLOW_UNPIN_NON_ELDER) and not self.v1_hh_has_elder_or_wc[hid]:
            return False
        return True

    def is_evictable(self, uid: str, allow_elder_eviction: bool = False) -> bool:
        if self.is_pinned_locked(uid):
            return False
        u = self.unit_map[uid]
        if u.get("wheelchair_count", 0) > 0:
            return False
        if u.get("has_elder", False) and not allow_elder_eviction:
            return False
        return True

    def assign_unit(self, uid: str, tid: str | None) -> None:
        u = self.unit_map[uid]
        old_tid = u.get("assigned_table_id")
        if old_tid == tid:
            return
        if old_tid is not None and old_tid in self.table_map:
            self._remove_unit_from_loads(u, old_tid)
        u["assigned_table_id"] = tid
        if tid is not None and tid in self.table_map:
            self._add_unit_to_loads(u, tid)

    def _check_exclusions_at_table(self, gids: list[str], table_gids: set[str]) -> bool:
        gset = set(gids)
        # Self-conflict inside unit
        for gid in gids:
            ex = self.excl_adj.get(gid)
            if ex and (ex & gset or ex & table_gids):
                return False
        return True

    def _check_caregivers_at_table(self, gids: list[str], table_gids: set[str]) -> bool:
        gset = set(gids)
        combined = gset | table_gids
        for gid in gids:
            cid = self.guests.get(gid, {}).get("caregiver_id")
            if cid and cid not in combined:
                return False
            for dep in self.caregiver_dependents.get(gid, ()):
                if dep not in combined:
                    return False
        return True

    def can_place_unit(
        self,
        unit: dict[str, Any],
        tid: str,
        ignore_unit_ids: set[str] | None = None,
        require_heated_for_elders: bool = True,
    ) -> bool:
        """Check H1-H6 feasibility for placing ``unit`` at ``tid`` (optionally ignoring evicted units)."""
        t = self.table_map[tid]
        uid = unit["unit_id"]
        hh = self.unit_to_hh.get(uid)

        # H6 pinned check
        if hh and uid in self.v1_unit_table and self.is_pinned_locked(uid):
            if tid != self.v1_unit_table[uid]:
                return False

        gids = unit.get("guest_ids", [])
        u_seats, u_wc, u_has_elder, _ = _compute_unit_stats(unit, self.guests)

        # H2 & H3 zone checks
        if u_wc > 0 and not self.eff_accessible(tid):
            return False
        if u_has_elder:
            if t["zone"] == ZONE_ENTRANCE_DRAUGHTY:
                return False
            if (
                require_heated_for_elders
                and not self.overrides.get(OVERRIDE_ALLOW_MAIN_HALL_ELDER)
                and t["zone"] != ZONE_HEATED
            ):
                return False

        # Compute effective table occupancy excluding ignore_unit_ids
        used_seats = self.table_seats[tid]
        used_wc = self.table_wc[tid]
        occ_gids = set(self.table_guest_ids[tid])
        if ignore_unit_ids:
            for ig_uid in ignore_unit_ids:
                ig_u = self.unit_map.get(ig_uid)
                if ig_u and ig_u.get("assigned_table_id") == tid:
                    ig_seats, ig_wc, _, _ = _compute_unit_stats(ig_u, self.guests)
                    used_seats -= ig_seats
                    used_wc -= ig_wc
                    occ_gids.difference_update(ig_u.get("guest_ids", []))

        if used_seats + u_seats > int(t["capacity"]):
            return False
        if used_wc + u_wc > self.eff_max_wheelchairs(tid):
            return False

        if not self._check_exclusions_at_table(gids, occ_gids):
            return False
        if not self._check_caregivers_at_table(gids, occ_gids):
            return False

        return True

    def can_place_group(
        self,
        units: list[dict[str, Any]],
        tid: str,
        ignore_unit_ids: set[str] | None = None,
    ) -> bool:
        """Check H1-H6 feasibility for placing multiple units together onto ``tid``."""
        t = self.table_map[tid]
        all_gids: list[str] = []
        tot_seats = 0
        tot_wc = 0
        any_elder = False
        for u in units:
            uid = u["unit_id"]
            if uid in self.v1_unit_table and self.is_pinned_locked(uid):
                if tid != self.v1_unit_table[uid]:
                    return False
            s, w, eld, _ = _compute_unit_stats(u, self.guests)
            tot_seats += s
            tot_wc += w
            if eld:
                any_elder = True
            all_gids.extend(u.get("guest_ids", []))

        if tot_wc > 0 and not self.eff_accessible(tid):
            return False
        if any_elder:
            if t["zone"] == ZONE_ENTRANCE_DRAUGHTY:
                return False
            if not self.overrides.get(OVERRIDE_ALLOW_MAIN_HALL_ELDER) and t["zone"] != ZONE_HEATED:
                return False

        used_seats = self.table_seats[tid]
        used_wc = self.table_wc[tid]
        occ_gids = set(self.table_guest_ids[tid])
        if ignore_unit_ids:
            for ig_uid in ignore_unit_ids:
                ig_u = self.unit_map.get(ig_uid)
                if ig_u and ig_u.get("assigned_table_id") == tid:
                    ig_seats, ig_wc, _, _ = _compute_unit_stats(ig_u, self.guests)
                    used_seats -= ig_seats
                    used_wc -= ig_wc
                    occ_gids.difference_update(ig_u.get("guest_ids", []))

        if used_seats + tot_seats > int(t["capacity"]):
            return False
        if used_wc + tot_wc > self.eff_max_wheelchairs(tid):
            return False
        if not self._check_exclusions_at_table(all_gids, occ_gids):
            return False
        if not self._check_caregivers_at_table(all_gids, occ_gids):
            return False
        return True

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

    def record_move(
        self,
        unit: dict[str, Any],
        from_tid: str | None,
        to_tid: str | None,
        reason_code: str,
        hop_depth: int,
        priority_household: str | None = None,
        conflict_label: str | None = None,
    ) -> None:
        uid = unit["unit_id"]
        hh = self.unit_to_hh.get(uid, {})
        gids = unit.get("guest_ids", [])
        seat_eq, _, _, _ = _compute_unit_stats(unit, self.guests)
        self.move_records.append(
            {
                "unit_id": uid,
                "household_id": hh.get("household_id", ""),
                "household_name": hh.get("name", hh.get("household_id", "Guest unit")),
                "guest_count": len(gids),
                "seat_equiv": seat_eq,
                "from_table_id": from_tid,
                "to_table_id": to_tid,
                "reason_code": reason_code,
                "hop_depth": hop_depth,
                "priority_household": priority_household,
                "conflict_label": conflict_label,
            }
        )


def _eviction_sort_key(ctx: _SolverContext, uid: str) -> tuple[int, int, int, str]:
    hh = ctx.unit_to_hh[uid]
    u = ctx.unit_map[uid]
    return (
        0 if hh.get("is_flex") else 1,
        1 if u.get("has_elder") else 0,
        u.get("seat_equiv", 1),
        uid,
    )


def _try_place_direct(
    ctx: _SolverContext,
    unit: dict[str, Any],
    reason_code: str,
    conflict_label: str | None = None,
) -> bool:
    """Level 0: place ``unit`` directly into lowest-cost valid table."""
    best_tid: str | None = None
    best_cost = float("inf")
    for t in ctx.tables:
        tid = t["table_id"]
        if ctx.can_place_unit(unit, tid):
            c = ctx.placement_delta_cost(unit, tid)
            if c < best_cost or (c == best_cost and (best_tid is None or tid < best_tid)):
                best_cost = c
                best_tid = tid
    if best_tid is None:
        return False
    orig_v1_tid = ctx.v1_unit_table.get(unit["unit_id"])
    was_empty_flex = best_tid in ctx.empty_in_v1_flex and ctx.table_guests_cnt[best_tid] == 0
    ctx.assign_unit(unit["unit_id"], best_tid)
    if was_empty_flex and best_tid not in ctx.opened_flex_tables:
        ctx.opened_flex_tables.add(best_tid)
    ctx.record_move(
        unit,
        from_tid=orig_v1_tid,
        to_tid=best_tid,
        reason_code=reason_code,
        hop_depth=0,
        conflict_label=conflict_label,
    )
    return True


def _find_direct_destinations_for_subset(
    ctx: _SolverContext,
    evicted_units: list[dict[str, Any]],
    excluded_tids: set[str],
) -> tuple[bool, dict[str, str], float]:
    """Greedily place every unit in ``evicted_units`` directly (0 extra hops) without mutating ctx."""
    # Sort hardest first so larger/constrained evicted units grab best slots
    ordered = sorted(
        evicted_units,
        key=lambda u: (u.get("wheelchair_count", 0) > 0, u.get("has_elder", False), u.get("seat_equiv", 0)),
        reverse=True,
    )
    temp_seats: dict[str, int] = {}
    temp_wc: dict[str, int] = {}
    temp_gids: dict[str, set[str]] = {}
    dest_map: dict[str, str] = {}
    total_cost = 0.0

    for eu in ordered:
        eu_seats, eu_wc, _, _ = _compute_unit_stats(eu, ctx.guests)
        eu_gids = eu.get("guest_ids", [])
        best_dest: str | None = None
        best_cost = float("inf")

        for t in ctx.tables:
            tid = t["table_id"]
            if tid in excluded_tids:
                continue
            # Quick load check including prior temp placements at tid
            add_seats = temp_seats.get(tid, 0)
            add_wc = temp_wc.get(tid, 0)
            if ctx.table_seats[tid] + add_seats + eu_seats > int(t["capacity"]):
                continue
            if ctx.table_wc[tid] + add_wc + eu_wc > ctx.eff_max_wheelchairs(tid):
                continue
            if not ctx.can_place_unit(eu, tid):
                continue
            extra_gids = temp_gids.get(tid, set())
            if extra_gids and not ctx._check_exclusions_at_table(eu_gids, extra_gids):
                continue

            c = ctx.placement_delta_cost(eu, tid)
            if c < best_cost or (c == best_cost and (best_dest is None or tid < best_dest)):
                best_cost = c
                best_dest = tid

        if best_dest is None:
            return False, {}, float("inf")
        dest_map[eu["unit_id"]] = best_dest
        temp_seats[best_dest] = temp_seats.get(best_dest, 0) + eu_seats
        temp_wc[best_dest] = temp_wc.get(best_dest, 0) + eu_wc
        temp_gids.setdefault(best_dest, set()).update(eu_gids)
        total_cost += best_cost

    return True, dest_map, total_cost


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


def _try_whole_household_single_table(
    ctx: _SolverContext,
    hh: dict[str, Any],
    units: list[dict[str, Any]],
) -> bool:
    """Attempt placing all unplaced units of a multi-unit household onto a single table."""
    if len(units) <= 1:
        return False
    # Build synthetic super-unit for L0/L1 search
    combined_gids: list[str] = []
    for u in units:
        combined_gids.extend(u.get("guest_ids", []))
    seat_eq = sum(2 if ctx.guests.get(gid, {}).get("is_wheelchair", False) else 1 for gid in combined_gids)
    wc_cnt = sum(1 for gid in combined_gids if ctx.guests.get(gid, {}).get("is_wheelchair", False))
    has_eld = any(ctx.guests.get(gid, {}).get("is_elder", False) for gid in combined_gids)
    eld_cnt = sum(1 for gid in combined_gids if ctx.guests.get(gid, {}).get("is_elder", False))

    hh_name = hh.get("name", hh["household_id"])

    # L0 direct check for whole household
    best_l0: tuple[float, str] | None = None
    for t in ctx.tables:
        tid = t["table_id"]
        if ctx.can_place_group(units, tid):
            c = 0.0
            if eld_cnt > 0 and t["zone"] == ZONE_MAIN_HALL:
                c += SOFT_WEIGHTS["elder_main_hall"] * eld_cnt
            if t.get("is_flex_table") and tid in ctx.empty_in_v1_flex and ctx.table_guests_cnt[tid] == 0:
                c += SOFT_WEIGHTS["open_flex_table"]
            if not has_eld and t["zone"] == ZONE_HEATED:
                c += 0.05
            if best_l0 is None or c < best_l0[0]:
                best_l0 = (c, tid)

    if best_l0 is not None:
        tid = best_l0[1]
        for u in units:
            ctx.assign_unit(u["unit_id"], tid)
            ctx.record_move(u, from_tid=ctx.v1_unit_table.get(u["unit_id"]), to_tid=tid, reason_code=REASON_DIRECT_FIT, hop_depth=0)
        return True

    # L1 eviction check for whole household
    best_l1: tuple[float, str, list[dict[str, Any]], dict[str, str]] | None = None
    for t in ctx.tables:
        t_target = t["table_id"]
        if int(t["capacity"]) < seat_eq or ctx.eff_max_wheelchairs(t_target) < wc_cnt:
            continue
        if wc_cnt > 0 and not ctx.eff_accessible(t_target):
            continue
        if has_eld:
            if t["zone"] == ZONE_ENTRANCE_DRAUGHTY:
                continue
            if not ctx.overrides.get(OVERRIDE_ALLOW_MAIN_HALL_ELDER) and t["zone"] != ZONE_HEATED:
                continue
        movable_uids = [
            uid for uid in ctx.table_unit_ids[t_target]
            if ctx.is_evictable(uid, allow_elder_eviction=False)
        ]
        if not movable_uids or not ctx.can_place_group(units, t_target, ignore_unit_ids=set(movable_uids)):
            continue
        movable_uids.sort(key=lambda uid: _eviction_sort_key(ctx, uid))
        cand_uids = movable_uids[:8]

        found = False
        for k in (1, 2, 3):
            if k > len(cand_uids):
                break
            for combo in itertools.combinations(cand_uids, k):
                if not ctx.can_place_group(units, t_target, ignore_unit_ids=set(combo)):
                    continue
                ev_units = [ctx.unit_map[eid] for eid in combo]
                ok, dest_map, ev_cost = _find_direct_destinations_for_subset(
                    ctx, ev_units, excluded_tids={t_target}
                )
                if not ok:
                    continue
                c_tot = ev_cost + (SOFT_WEIGHTS["elder_main_hall"] * eld_cnt if t["zone"] == ZONE_MAIN_HALL else 0.0)
                if best_l1 is None or c_tot < best_l1[0]:
                    best_l1 = (c_tot, t_target, ev_units, dest_map)
                found = True
            if found:
                break

    if best_l1 is None:
        return False

    _, t_target, ev_units, dest_map = best_l1
    ctx.max_escalation_level = max(ctx.max_escalation_level, 1)
    for eu in ev_units:
        e_uid = eu["unit_id"]
        e_hh = ctx.unit_to_hh[e_uid]
        e_from = ctx.v1_unit_table.get(e_uid) or eu.get("assigned_table_id")
        e_dest = dest_map[e_uid]
        ctx.assign_unit(e_uid, e_dest)
        e_reason = REASON_EVICT_FLEX_FOR_PRIORITY if e_hh.get("is_flex") else REASON_EVICT_STANDARD_FOR_PRIORITY
        ctx.record_move(
            eu,
            from_tid=e_from,
            to_tid=e_dest,
            reason_code=e_reason,
            hop_depth=1,
            priority_household=hh_name,
        )
    for u in units:
        ctx.assign_unit(u["unit_id"], t_target)
        ctx.record_move(
            u,
            from_tid=ctx.v1_unit_table.get(u["unit_id"]),
            to_tid=t_target,
            reason_code=REASON_SEATED_AFTER_EVICTION if ctx.v1_unit_table.get(u["unit_id"]) is None else REASON_EVICT_STANDARD_FOR_PRIORITY,
            hop_depth=1,
        )
    return True


def _group_caregiver_cliques(gids: list[str], guests: dict[str, dict[str, Any]]) -> list[list[str]]:
    """Partition ``gids`` into inseparable caregiver cliques (never split guest from caregiver)."""
    gset = set(gids)
    parent = {g: g for g in gids}

    def find(x: str) -> str:
        while parent[x] != x:
            parent[x] = parent[parent[x]]
            x = parent[x]
        return x

    def union(a: str, b: str) -> None:
        ra, rb = find(a), find(b)
        if ra != rb:
            parent[rb] = ra

    for g in gids:
        cid = guests.get(g, {}).get("caregiver_id")
        if cid and cid in gset:
            union(g, cid)

    groups: dict[str, list[str]] = {}
    for g in gids:
        groups.setdefault(find(g), []).append(g)
    return list(groups.values())


def _make_sub_unit(
    base_unit: dict[str, Any],
    sub_id: str,
    gids: list[str],
    guests: dict[str, dict[str, Any]],
) -> dict[str, Any]:
    seat_eq = sum(2 if guests.get(g, {}).get("is_wheelchair", False) else 1 for g in gids)
    wc_cnt = sum(1 for g in gids if guests.get(g, {}).get("is_wheelchair", False))
    has_eld = any(guests.get(g, {}).get("is_elder", False) for g in gids)
    has_cg_link = any(
        guests.get(g, {}).get("caregiver_id") in gids for g in gids
    )
    return {
        "unit_id": sub_id,
        "is_atomic": has_cg_link,
        "guest_ids": list(gids),
        "seat_equiv": seat_eq,
        "wheelchair_count": wc_cnt,
        "has_elder": has_eld,
        "assigned_table_id": None,
    }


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
    ctx.audit_fallback_count = 0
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
                        ctx.audit_fallback_count += 1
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
            "audit_fallback_count": 0,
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
        "audit_fallback_count": ctx.audit_fallback_count,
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
