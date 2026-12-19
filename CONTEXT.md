# CONTEXT.md — Domain, Architecture & Solver Specification

## 1. Domain Wedge & Target Customer

- **Target Segment**: NRI / diaspora seated wedding receptions (200–400 guests) and luxury winter destination sit-down banquets (150–280 guests) with assigned round tables, accessibility/elder seating rules, and family-politics exclusions.
- **Explicit Non-Goal**: Mass domestic Indian open-buffet weddings with unseated free-flow dining. Every guest in this system is assigned to a specific table with a zone (`HEATED`, `MAIN_HALL`, `ENTRANCE_DRAUGHTY`), capacity, and wheelchair slot limit.
- **Operational Reality**: Hours before doors open, wedding planners handle late RSVPs (extended relatives, wheelchair elders), new feud exclusions ("keep Uncle Verma away from Uncle Mehra"), outdoor heater failures, and household cancellations. Full hall reshuffles invalidate printed place cards and overwhelm floor ushers.

## 2. Core Differentiator — Zero-Hallucination Quiet Repair

- **Quiet Repair (L0–L4 Escalation Ladder)** vs. **Full Re-Solve Baseline**:
  - **L0 (Direct Slack)**: Seat incoming or displaced units into existing slack without moving any prior guest.
  - **L1 (Targeted Eviction)**: Evict movable non-elder or `is_flex=True` units from saturated `HEATED` or conflicted tables into `MAIN_HALL` or `ENTRANCE_DRAUGHTY` slack.
  - **L2 (Flex Activation / 2-Hop Swap)**: Activate empty `is_flex_table` overflow tables or execute minimal 2-hop swap chains.
  - **L3 (Controlled Split)**: Split non-atomic (`is_atomic=False`) households across adjacent tables (`adjacent_ids`) only when single-table placement fails.
  - **L4 (Honest Blocker Diagnostics)**: When strict H1–H6 rules cannot be satisfied, return `status="UNSOLVABLE"` (`state=null`), pinpoint exact seat/wheelchair deficits, and simulate **3 policy overrides** (`allow_main_hall_elder`, `allow_unpin_non_elder`, `activate_flex_accessible`).
- **Deterministic Explainability**:
  - Fixed-template `AuditCard` items (`TPL_RELOCATE_NON_ELDER`, `TPL_SEAT_NEW_UNIT`, `TPL_SPLIT_FEUD_PAIR`, `TPL_ACTIVATE_FLEX`, `TPL_CANCEL_HOUSEHOLD`) — zero free-form LLM prose.
  - Copyable `UsherChangeRow` actions (`MOVE`, `SEAT_NEW`, `REMOVE`, `STAY`) for floor ushers.
  - Independent `engine/validator.py` (AST-isolated from `solver` and `baseline`) and Kuhn-Munkres (`O(n^3)`) Hungarian table-label alignment so full re-solve churn is measured fairly without table-label permutation noise.

## 3. Hard Constraints (H1–H6)

All solved plans (`status="SOLVED"`) MUST pass `engine/validator.py` with **0 hard violations**:

- **H1 (`H1_CAPACITY`, `H1_WHEELCHAIR_CAP`)**: Sum of unit `seat_equiv` per table `<= capacity` (in generated venues, `seat_equiv` counts `2` per wheelchair guest and `1` per non-wheelchair guest), and total `wheelchair_count <= max_wheelchairs`.
- **H2 (`H2_ACCESSIBLE`)**: Every wheelchair guest (`is_wheelchair=True`) is seated at an `is_accessible=True` table (unless `activate_flex_accessible` activates an overflow flex table).
- **H3 (`H3_ELDER_DRAUGHT`)**: No elder (`is_elder=True`) is seated at an `ENTRANCE_DRAUGHTY` table.
- **H4 (`H4_EXCLUSION`)**: No active exclusion pair `(guest_a, guest_b)` shares the same `table_id`.
- **H5 (`H5_CAREGIVER`)**: Every guest with `caregiver_id != null` sits at the exact same `table_id` as their caregiver.
- **H6 (`H6_PINNED`)**: Every household with `is_pinned=True` in `v1` keeps its original `v1` table assignment(s), unless `overrides.allow_unpin_non_elder=True` AND that household has no elders or wheelchair guests.
- **Conservation & Audit**: Exact active guest conservation (`GUEST_CONSERVATION`) across `(v1, disruptions) -> v2`, plus complete `audit_trail` coverage (`AUDIT_COMPLETENESS`) for every `v1` guest whose table changed in `v2` (when `not is_baseline` and `status == "SOLVED"`).

## 4. Soft-Cost Objective `J`

Quiet Repair minimizes total disruption `J`:
- Move `is_flex=True` guest: **1.0**
- Move standard (`is_flex=False`) guest: **2.5**
- Split a non-atomic household across **adjacent** tables (`adjacent_ids`): **6.0**
- Split a non-atomic household across **non-adjacent** tables: **12.0**
- Elder seated in `MAIN_HALL` (outside `HEATED`): **4.0**
- Active table under-filled (`< 4` occupied seats): **3.0**
- Opening a previously empty `is_flex_table`: **1.5**

## 5. Frozen Contract & Verification

- **Frozen Contract**: `contract/schema.json` defines `VenueState`, `DisruptionRequest`, and `RepairResponse`.
- **Golden Fixtures**: `contract/fixtures/{venue_v1,change_late_rsvp,result_v2,result_blocker}.json`.
- **Gate Command**: `python tools/gate.py` enforces (1) JSON schema checks (`tools/check_contract.py`), (2) AST isolation of `engine/validator.py` from `solver`/`baseline`, and (3) `unittest discover -s tests -v`.

## 6. AWS Deployment Plan

- **Compute**: Python 3.12 AWS Lambda (`lambda/handler.py`) behind a CORS-enabled **Lambda Function URL** using stdlib only.
- **Persistence**: Amazon DynamoDB storing versioned event documents (`v1`, `v2`, ...) keyed by `event_id` and `version`.
- **Frontend**: React web app in `/web` deployed on **AWS Amplify**, consuming the frozen `RepairResponse` JSON contract for floor-plan diffing, audit cards, usher sheets, and Blocker Diagnostics.
- **Optional (Slice 6)**: AWS Standard Step Functions executing `quiet_repair` and `full_resolve_baseline` branches in parallel.
