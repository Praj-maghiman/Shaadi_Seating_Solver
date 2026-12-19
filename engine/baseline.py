"""Quality-only Full Re-Solve Baseline solver and naive comparison helper (pure Python 3.12 stdlib)."""

from __future__ import annotations

import random
import time
from typing import Any

from engine.model import (
    DEFAULT_OVERRIDES,
    OVERRIDE_ACTIVATE_FLEX_ACCESSIBLE,
    OVERRIDE_ALLOW_UNPIN_NON_ELDER,
    ZONE_ENTRANCE_DRAUGHTY,
    ZONE_HEATED,
    ZONE_MAIN_HALL,
    apply_disruptions_metadata,
)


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


def _unit_stats(unit: dict[str, Any], guests: dict[str, dict[str, Any]]) -> tuple[int, int, bool]:
    seat_eq = 0
    wc_cnt = 0
    has_eld = False
    for gid in unit.get("guest_ids", []):
        g = guests.get(gid, {})
        is_wc = bool(g.get("is_wheelchair", False))
        seat_eq += 2 if is_wc else 1
        if is_wc:
            wc_cnt += 1
        if g.get("is_elder", False):
            has_eld = True
    return seat_eq, wc_cnt, has_eld


def _normalize_units(state: dict[str, Any]) -> None:
    guests = state.get("guests", {})
    for hh in state.get("households", []):
        for u in hh.get("units", []):
            seat_eq, wc_cnt, has_eld = _unit_stats(u, guests)
            u["seat_equiv"] = seat_eq
            u["wheelchair_count"] = wc_cnt
            u["has_elder"] = has_eld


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
