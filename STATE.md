# STATE.md — Project Progress Tracker

## Current Slice
- **SLICE 0 (Repo Harness & Frozen Contract)**: **DONE**
  - `AGENT_RULES.md`, `STATE.md`, frozen `contract/schema.json`, 4 golden fixtures, `tools/check_contract.py`, `tools/gate.py`, stub `tools/invoke_local.py`, and Claude Agent SDK harness (`CLAUDE.md`, `CONTEXT.md`, `FEATURES.md`, `LOG.md`).
- **SLICE 1 (Backend Model, Hungarian Aligner, Independent Validator & Venue Generators)**: **DONE**
  - `engine/model.py`, `engine/hungarian.py`, `engine/validator.py`, `engine/venue_gen.py`, `tests/test_validator.py`; tightened `tools/gate.py` to disallow exit code 5 (`0` tests).
- **SLICE 2 (Quiet-Repair Solver L0–L4, Deterministic Templates & Usher Change Sheet)**: **DONE**
  - `engine/templates.py`, `engine/changesheet.py`, `engine/solver.py`, `tests/test_solver.py`; closed `H1_CAPACITY` validator loophole (`engine/validator.py`) and aligned `venue_v1.json`/`result_v2.json` with explicit human approval.
- **SLICE 3 (Quality-Only Baseline, Causal Audit Polish, Presets, Pipeline Entrypoint & 3-Seed Benchmark)**: **DONE**
  - `engine/baseline.py`, `engine/presets.py`, `engine/pipeline.py`, causal-order polish in `engine/solver.py`, Hungarian baseline scoring in `engine/validator.py` (`is_baseline=True`), wired `tools/invoke_local.py`, and `tests/test_bench.py` + `tests/benchmark_results.json`.
- **SLICE 4 (`F4.1` Frontend Single-Page React + TypeScript + Tailwind UI)**: **DONE**
  - `web/` Vite + React + TypeScript + Tailwind v4 app (`src/api.ts`, `src/types.ts`, `src/utils/metrics.ts`, `src/components/HeaderBar.tsx`, `KpiBanner.tsx`, `BlockerPanel.tsx`, `HallGrid.tsx`, `TableInspector.tsx`, `SidePanel.tsx`, `src/mocks/*.json`). Supports Live AWS Mode (`VITE_API_URL`) and Fixture Mock Mode (`contract/fixtures/*.json` + preset snapshots).

## Backend Lane (`/engine`, `/tests`)
- **Done (Slice 1, Slice 2 & Slice 3)**:
  - `engine/model.py`: zone/disruption/override/soft-weight constants + immutable `apply_disruptions_metadata`, `build_guest_to_table_map`, `compute_table_loads`.
  - `engine/hungarian.py`: pure-Python `O(n^3)` Kuhn-Munkres `aligned_move_count`.
  - `engine/validator.py`: AST-isolated H1–H6, `H1_TABLE_TAMPER`, `GUEST_CONSERVATION`, and `AUDIT_COMPLETENESS` validator independently reading all table attributes (`capacity`, `is_accessible`, `max_wheelchairs`, `is_flex_table`, `zone`) from `expected_tables`, recomputing `seat_equiv` from `guests[gid]["is_wheelchair"]`, verifying stored `unit["seat_equiv"]`, and scoring `is_baseline=True` via Kuhn-Munkres Hungarian alignment.
  - `engine/venue_gen.py`: deterministic `generate_nri_ballroom_400`, `generate_destination_240`, and `generate_unsolvable_overload`.
  - `engine/templates.py`: fixed deterministic reason templates (`render_move_reason`) and schema-valid `AuditCard` builder (`build_audit_card`).
  - `engine/changesheet.py`: `build_usher_change_sheet` and `format_usher_sheet_text` for floor ushers.
  - `engine/solver.py`: `repair_plan` L0–L3 escalation ladder + L4 Blocker Diagnostics with 3 real dry-run override simulations (`allow_main_hall_elder`, `allow_unpin_non_elder`, `activate_flex_accessible`), causal topological audit ordering (`_causal_order_records`), and `audit_fallback_count` telemetry.
  - `engine/baseline.py`: `solve_quality_baseline` (`move_weight=0`, hardest-first + local swap fallback) and `naive_manual_repair` comparison helper.
  - `engine/presets.py`: `PRESET_IDS` & `get_preset` for `nri_ballroom_400`, `destination_240`, `unsolvable_overload`.
  - `engine/pipeline.py`: `execute_repair_pipeline` single AWS-ready entrypoint returning schema-validated `RepairResponse` and raising `InvalidPlanError` if `SOLVED` fails independent validation.
  - `tests/test_validator.py`, `tests/test_solver.py`, & `tests/test_bench.py`: 26 unit tests passing (including `H1_TABLE_TAMPER` tests, `InvalidPlanError` mock test, `PYTHONHASHSEED=0..3` determinism check, `audit_fallback_count == 0` check, 3-seed NRI-400 and Destination-240 benchmarks with `naive_manual_repair` validation, `unsolvable_overload` + override pipeline, causal audit order, and `tests/benchmark_results.json`).
- **Pending**: None (Backend Lane complete through Slice 3).

## AWS Lane (`/infra`, `/lambda`)
- Status: Scaffolded (`lambda/__init__.py`, `infra/.gitkeep`); `engine/pipeline.py` & `tools/invoke_local.py` wired to real pipeline.
- Pending (Slice A): `lambda/handler.py`, DynamoDB state persistence, Function URL.

## Frontend Lane (`/web`)
- **Done (Slice 4 / `F4.1`)**:
  - `web/src/api.ts`: dual-mode client supporting **Live AWS Mode** (`GET ?preset=...` and `POST /` when `VITE_API_URL` is set) and **Fixture Mock Mode** (importing `contract/fixtures/*.json` + `web/src/mocks/*.json` snapshots) when `VITE_API_URL` is empty.
  - `web/src/components/`: `HeaderBar.tsx` (preset selector, `Inject Chaos & Run Quiet Repair`, Reset to `v1`, Live AWS Execution Badge), `KpiBanner.tsx` (before/after KPI comparison + `Locked v1` / `Full Re-Solve` / `Quiet Repair` segmented switch), `HallGrid.tsx` (2D zone-grouped hall grid across Heated Indoor, Main Hall, Near Entrance/Draughty, Reserve Flex Tables + fill meters, accessibility/VIP/flex/elder icons, and diff badges), `TableInspector.tsx`, `SidePanel.tsx` (Audit Cards, copyable Usher Change Sheet, Validator & Proof with raw vs. Hungarian-aligned breakdown), and `BlockerPanel.tsx` (L4 diagnostics + 3 override previews with re-run).
  - Verified with `npm run lint`, `npm run build`, and Playwright headless browser checks across all 3 presets, all 3 view modes, override re-run, and frozen fixtures (`?fixture=golden` and `?fixture=blocker`) with 0 console errors/warnings.

## Shared Contract Status (`/contract`)
- `contract/schema.json`: Frozen JSON Schema for `VenueState`, `DisruptionRequest`, and `RepairResponse`.
- `contract/fixtures/venue_v1.json`: 6-table, 42-guest golden fixture (human-approved `T1` 1-seat math fix: `U_SHARMA_1.seat_equiv=3`, `G10`/`G14` in `U_VERMA_2`/`U_PATEL_2` on `T4` so `T1` is `10/10` and `T2` is `9/10` true wheelchair=2 seats).
- `contract/fixtures/change_late_rsvp.json`: Late RSVP (+6 Kapoor family) + warm-table feud disruption request.
- `contract/fixtures/result_v2.json`: `SOLVED` `RepairResponse` consistent with updated `venue_v1.json` (`U_KAPOOR_1.seat_equiv=3`, `T1=10/10`, `T2=10/10`), 2 template audit cards, usher change sheet, and high-churn baseline.
- `contract/fixtures/result_blocker.json`: `UNSOLVABLE` `RepairResponse` with 3 override previews for Frontend Blocker Panel.

## Known Issues
- None.

## Next Actions
1. Begin **Slice A (`FA.1`)**: implement `lambda/handler.py`, DynamoDB persistence, and Function URL wrapping `engine/pipeline.py`.
2. Verify via `python tools/gate.py` + AWS smoke test.
