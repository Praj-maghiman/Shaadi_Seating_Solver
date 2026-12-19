# STATE.md — Project Progress Tracker

## Current Slice
- **SLICE 0 (Repo Harness & Frozen Contract)**: **DONE**
  - `AGENT_RULES.md`, `STATE.md`, frozen `contract/schema.json`, 4 golden fixtures, `tools/check_contract.py`, `tools/gate.py`, stub `tools/invoke_local.py`, and Claude Agent SDK harness (`CLAUDE.md`, `CONTEXT.md`, `FEATURES.md`, `LOG.md`).
- **SLICE 1 (Backend Model, Hungarian Aligner, Independent Validator & Venue Generators)**: **DONE**
  - `engine/model.py`, `engine/hungarian.py`, `engine/validator.py`, `engine/venue_gen.py`, `tests/test_validator.py`; tightened `tools/gate.py` to disallow exit code 5 (`0` tests).
- **SLICE 2 (Quiet-Repair Solver L0–L4, Deterministic Templates & Usher Change Sheet)**: **DONE**
  - `engine/templates.py`, `engine/changesheet.py`, `engine/solver.py`, `tests/test_solver.py`; closed `H1_CAPACITY` validator loophole (`engine/validator.py`) and aligned `venue_v1.json`/`result_v2.json` with explicit human approval.

## Backend Lane (`/engine`, `/tests`)
- **Done (Slice 1 & Slice 2)**:
  - `engine/model.py`: zone/disruption/override/soft-weight constants + immutable `apply_disruptions_metadata`, `build_guest_to_table_map`, `compute_table_loads`.
  - `engine/hungarian.py`: pure-Python `O(n^3)` Kuhn-Munkres `aligned_move_count`.
  - `engine/validator.py`: AST-isolated H1–H6, `GUEST_CONSERVATION`, and `AUDIT_COMPLETENESS` validator independently recomputing `seat_equiv` from `guests[gid]["is_wheelchair"]` and verifying stored `unit["seat_equiv"]`.
  - `engine/venue_gen.py`: deterministic `generate_nri_ballroom_400`, `generate_destination_240`, and `generate_unsolvable_overload`.
  - `engine/templates.py`: fixed deterministic reason templates (`render_move_reason`) and schema-valid `AuditCard` builder (`build_audit_card`).
  - `engine/changesheet.py`: `build_usher_change_sheet` and `format_usher_sheet_text` for floor ushers.
  - `engine/solver.py`: `repair_plan` L0–L3 escalation ladder + L4 Blocker Diagnostics with 3 real dry-run override simulations (`allow_main_hall_elder`, `allow_unpin_non_elder`, `activate_flex_accessible`).
  - `tests/test_validator.py` & `tests/test_solver.py`: 15 unit tests passing (golden fixtures, seed-42 NRI-400/dest-240/unsolvable, lied `seat_equiv` catch, 8/8 mutations, Hungarian symmetry invariance, AST isolation, L0–L4 solver coverage).
- **Pending (Slice 3+)**: `engine/baseline.py`, `tests/test_bench.py`.

## AWS Lane (`/infra`, `/lambda`)
- Status: Scaffolded (`lambda/__init__.py`, `infra/.gitkeep`).
- Pending (Slice A): `lambda/handler.py`, DynamoDB state persistence, Function URL, and `tools/invoke_local.py` wiring.

## Frontend Lane (`/web`)
- Status: Scaffolded (`web/.gitkeep`).
- Pending (Slice 4): React UI rendering `VenueState`, `RepairResponse` (`quiet_repair` vs `full_resolve_baseline`), audit cards, usher change sheet, and Blocker Panel.

## Shared Contract Status (`/contract`)
- `contract/schema.json`: Frozen JSON Schema for `VenueState`, `DisruptionRequest`, and `RepairResponse`.
- `contract/fixtures/venue_v1.json`: 6-table, 42-guest golden fixture (human-approved `T1` 1-seat math fix: `U_SHARMA_1.seat_equiv=3`, `G10`/`G14` in `U_VERMA_2`/`U_PATEL_2` on `T4` so `T1` is `10/10` and `T2` is `9/10` true wheelchair=2 seats).
- `contract/fixtures/change_late_rsvp.json`: Late RSVP (+6 Kapoor family) + warm-table feud disruption request.
- `contract/fixtures/result_v2.json`: `SOLVED` `RepairResponse` consistent with updated `venue_v1.json` (`U_KAPOOR_1.seat_equiv=3`, `T1=10/10`, `T2=10/10`), 2 template audit cards, usher change sheet, and high-churn baseline.
- `contract/fixtures/result_blocker.json`: `UNSOLVABLE` `RepairResponse` with 3 override previews for Frontend Blocker Panel.

## Known Issues
- None.

## Next Actions
1. Begin **Slice 3 (`F3.1`–`F3.2`)**: implement `engine/baseline.py` (quality-only full re-solve) and `tests/test_bench.py` (3-seed benchmark vs aligned baseline).
2. Verify via `python tools/gate.py`.
