# Algorithms & Constraint Specification

## 1. Hard Constraints (`H1`–`H6`) & Integrity Rules

All `SOLVED` plans must pass `engine/validator.py` with **0 hard violations**. If `execute_repair_pipeline` ever receives an invalid `SOLVED` plan, it raises `InvalidPlanError`.

| Identifier | Rule | Enforcement & Override Behaviour |
|---|---|---|
| `H1` (`H1_CAPACITY`, `H1_WHEELCHAIR_CAP`, `H1_TABLE_TAMPER`) | Sum of `seat_equiv` per table $\le$ `capacity` (wheelchair guest = `2`, standard = `1`); `wheelchair_count` $\le$ `max_wheelchairs`; candidate tables must not mutate `capacity`, `zone`, or `is_flex_table` | Independently recomputed from `guests[gid].is_wheelchair` in `validator.py` |
| `H2` (`H2_ACCESSIBLE`) | Every wheelchair guest sits at an `is_accessible=True` table | Overridable on flex tables when `overrides.activate_flex_accessible = True` |
| `H3` (`H3_ELDER_DRAUGHT`) | No elder (`is_elder=True`) may sit at an `ENTRANCE_DRAUGHTY` table | Strictly enforced in `validator.py` (never relaxed by `allow_main_hall_elder`) |
| `H4` (`H4_EXCLUSION`) | No exclusion pair `(guest_a, guest_b)` shares the same `table_id` | Checked across all active exclusions |
| `H5` (`H5_CAREGIVER`) | Every guest with `caregiver_id != null` sits at the exact same `table_id` as their caregiver | Enforced across all seated units |
| `H6` (`H6_PINNED`) | Every household with `is_pinned=True` keeps its original `table_id` | Overridable only if `overrides.allow_unpin_non_elder = True` AND household has no elder/wheelchair guests |
| `GUEST_CONSERVATION` | Exact active guest set conservation across `(Original Seating, disruptions) -> Repaired Seating` | Enforced in `validator.py` |
| `AUDIT_COMPLETENESS` | Every relocated original guest must be covered by an `AuditCard` (`not is_baseline`) | Enforced in `validator.py` |

### Solver vs. Validator Policy Distinction on `MAIN_HALL` Elders

- `validator.py` and `baseline.py` treat `ENTRANCE_DRAUGHTY` as the hard `H3` boundary; placing an elder in `MAIN_HALL` is valid in `validator.py` and incurs a soft penalty (`elder_main_hall = 4.0` in `model.py`, `+80.0` in `baseline.py`).
- `solver.py` treats `zone != HEATED` as a strict placement block for elders unless `overrides.allow_main_hall_elder = True`.

---

## 2. Soft-Cost Disruption Objective (`engine/model.py`)

Quiet Repair minimizes total disruption cost `J` using the following weights (`SOFT_WEIGHTS`):

| Disruption Factor | Weight |
|---|---|
| Move `is_flex=True` guest | `1.0` |
| Move standard (`is_flex=False`) guest | `2.5` |
| Open a previously empty `is_flex_table` | `1.5` |
| Active table under-filled (`< 4` occupied seats) | `3.0` |
| Elder seated in `MAIN_HALL` (outside `HEATED`) | `4.0` |
| Split non-atomic household across adjacent tables | `6.0` |
| Split non-atomic household across non-adjacent tables | `12.0` |

---

## 3. Progressive Repair Escalation Ladder (`L0`–`L4`)

```mermaid
flowchart TD
    START["Disrupted Units & Rule Violations"] --> L0["L0: Direct Slack Placement"]
    L0 -->|"Placed"| DONE["SOLVED (Minimal Moves)"]
    L0 -->|"No Direct Fit"| L1["L1: 1-Hop Eviction of Flex / Non-Elder Units"]
    L1 -->|"Placed"| DONE
    L1 -->|"Blocked"| L2["L2: Flex Table Activation & Bounded 2-Hop Ejection"]
    L2 -->|"Placed"| DONE
    L2 -->|"Blocked"| L3["L3: Controlled Split (is_atomic=False across adjacent_ids)"]
    L3 -->|"Placed"| DONE
    L3 -->|"Infeasible"| L4["L4: Honest Blocker Diagnostics + 3 Override Dry-Runs"]
```

---

## 4. Pipeline Pseudocode

```python
def execute_repair_pipeline(v1_state, disruption_request, overrides):
    qr_res = repair_plan(v1_state, disruption_request, overrides=overrides)
    base_res = solve_quality_baseline(v1_state, disruption_request, seed=42, overrides=overrides)

    qr_validation = validate_plan(v1_state, disruption_request, qr_res["state"], is_baseline=False, ...)
    base_validation = validate_plan(v1_state, disruption_request, base_res["state"], is_baseline=True, ...)

    if qr_res["status"] == "SOLVED" and not qr_validation["is_valid"]:
        raise InvalidPlanError("Quiet Repair failed independent validation")

    return build_repair_response(qr_res, qr_validation, base_res, base_validation)
```

---

## 5. Hungarian-Aligned Movement Measurement (`engine/hungarian.py`)

When a full re-solve regenerates seating from scratch, it may place the same group of guests together at `T07` instead of `T03`. Comparing table IDs directly would count every guest at that table as "moved" even though the physical grouping is identical.

`engine/hungarian.py` implements the $O(n^3)$ Kuhn-Munkres maximum-weight bipartite matching algorithm where $n = \max(|\text{tables}_{v1}|, |\text{tables}_{v2}|)$:

1. Build an overlap matrix $W[i][j]$ counting shared active guests between original table $i$ and new table $j$.
2. Find the 1-to-1 table relabeling maximizing $\sum W[i][\pi(i)]$.
3. Report $\text{aligned\_moved\_guests} = |\text{shared\_guests}| - \text{max\_overlap}$.

For example, in the 400-guest NRI Ballroom (`seed=42`), the Full Re-Solve baseline has `364` raw table-ID changes, which reduces to **`193` Hungarian-aligned guest movements** after optimal table-label alignment.
