# LOG.md — Append-Only Session Log

## Session 1 — Slice 0 Completion (2026-12-19)
- **Status**: `PASS` (`GATE_EXIT=0`)
- **Summary**: Verified repo harness, frozen `contract/schema.json`, and 4 golden fixtures (`venue_v1.json`, `change_late_rsvp.json`, `result_v2.json`, `result_blocker.json`) via `python tools/gate.py`.
- **Gate Output Summary**:
  - `[1/3] Contract Schema Check`: 4/4 fixtures PASS (`DisruptionRequest`, `RepairResponse` x2, `VenueState`).
  - `[2/3] Validator Isolation AST Check`: Skipped cleanly (Slice 0).
  - `[3/3] Unit Tests`: 0 tests ran (Slice 0 exception).
  - `OVERALL GATE: PASS`

## Session 2 — Slice 1 Implementation & Harness Setup (2026-12-19)
- **Status**: `PASS` (`GATE_EXIT=0`)
- **Summary**: Added Claude Agent SDK harness (`CLAUDE.md`, `CONTEXT.md`, `FEATURES.md`, `LOG.md`), marked Slice 0 `DONE`, implemented Backend Slice 1 (`engine/model.py`, `engine/hungarian.py`, `engine/validator.py`, `engine/venue_gen.py`, `tests/test_validator.py`), and tightened `tools/gate.py` so `unittest` exit code `5` (0 tests) fails.
- **Verification**:
  - `python tools/gate.py`: `Contract Check: PASS` (4/4 fixtures), `Validator Isolation: PASS`, `Unit Tests: PASS` (`Ran 7 tests in 0.106s`, `OK`).
  - Seed-42 `generate_nri_ballroom_400(42)` metrics: `400` guests, `44` tables, `HEATED` fill `119/120 (99.17%)`, `HEATED + ACCESSIBLE` free seats `{'T01': 0, 'T02': 0, 'T03': 0, 'T04': 0}`, `10` wheelchair+caregiver pairs, `23` additional elders, `21` flex households, `6` pinned VIP households, `17` exclusions.
  - Multi-seed check (seeds `1..10`) valid (`0` H1–H6 violations) across all 3 venue generators.
- **Notes / Issues Resolved**:
  - Resolved `venue_v1.json` `T1` wheelchair seat-count alignment by validating `H1_CAPACITY` against `max(unit.seat_equiv, len(guest_ids))` while `venue_gen.py` sets `seat_equiv = sum(2 if is_wheelchair else 1)`.
  - Fixed a surname mismatch on `T01`'s second household and removed unused draft variables in `generate_destination_240` in `engine/venue_gen.py`.

## Session 3 — `H1_CAPACITY` Loophole Closure & Slice 2 Quiet-Repair Solver (2026-12-19)
- **Status**: `PASS` (`GATE_EXIT=0`)
- **Summary**:
  1. **Human-Approved Validator & Fixture Fix**: Closed the `H1_CAPACITY` loophole in `engine/validator.py` by independently recomputing every table's seat-equivalents from `guests[gid]["is_wheelchair"]` (`2` if wheelchair else `1`) and flagging `H1_CAPACITY` whenever any unit's stored `seat_equiv` disagrees with the computed value. With explicit human approval, fixed the 1-seat wheelchair math bug in `contract/fixtures/venue_v1.json` and `contract/fixtures/result_v2.json` (`U_SHARMA_1.seat_equiv=3`, `U_KAPOOR_1.seat_equiv=3`, relocated `G10`/`G14` to `U_VERMA_2`/`U_PATEL_2` on `T4` in `v1`/`qr` and `T5`/`T4` in `baseline` so `T1` and `T2` never exceed capacity `10`). Added `test_h1_capacity_catches_lied_seat_equiv` in `tests/test_validator.py`.
  2. **Backend Slice 2 (`F2.1`, `F2.2`, `F2.3`)**: Implemented `engine/templates.py`, `engine/changesheet.py`, `engine/solver.py` (L0 Direct Fit, L1 1-Hop Eviction, L2 Bounded 2-Hop Ejection Chain, L3 Controlled Non-Atomic Split preserving atomic/caregiver pairs, L4 Blocker Diagnostics with 3 real dry-run override simulations), and `tests/test_solver.py` (7 comprehensive tests).
- **Verification**:
  - `python tools/gate.py`: `Contract Check: PASS` (4/4 fixtures), `Validator Isolation: PASS`, `Unit Tests: PASS` (`Ran 15 tests`, `OK`).
  - Seed-42 `generate_nri_ballroom_400(42)` repair: `SOLVED`, `0` hard violations, `moved_guests=12` (3 tables touched, 100.0% family cohesion), `< 20 ms` solve time, full template `audit_trail` and `usher_change_sheet`.

## Session 4 — Slice 3 Quality Baseline, Pipeline Entrypoint & 3-Seed Benchmark (2026-12-19)
- **Status**: `PASS` (`GATE_EXIT=0`)
- **Summary**:
  1. Implemented `engine/baseline.py` (`solve_quality_baseline` with `move_weight=0`, hardest-first placement, seeded tie-breaking, and local swap fallback + `naive_manual_repair` comparison helper).
  2. Added `_causal_order_records` topological pass in `engine/solver.py` so table evacuation cards precede cards reusing freed tables while preserving sequential `AUD_###` IDs and `AUDIT_COMPLETENESS`.
  3. Updated `engine/validator.py` (`is_baseline=True`) to compute `moved_guests` via `engine.hungarian.aligned_move_count` (keeping `engine/validator.py` strictly isolated from `solver`, `baseline`, `pipeline`, and `presets`).
  4. Added `engine/presets.py`, `engine/pipeline.py` (`execute_repair_pipeline`), wired `tools/invoke_local.py` (supporting fixture paths and `--preset`), and added `tests/test_bench.py` + `tests/benchmark_results.json`.
- **Measured 3-Seed Benchmark Results (`tests/benchmark_results.json`)**:
  - `nri_ballroom_400` (`seed=42`): Quiet Repair `12 moved / 10ms / 100.0% cohesion` vs Aligned Full Re-Solve `364 -> 193 moved / 32ms / 100.0% cohesion` (`16.08x` reduction, Valid=`True`).
  - `nri_ballroom_400` (`seed=101`): Quiet Repair `12 moved / 7ms / 100.0% cohesion` vs Aligned Full Re-Solve `367 -> 195 moved / 34ms / 100.0% cohesion` (`16.25x` reduction, Valid=`True`).
  - `nri_ballroom_400` (`seed=202`): Quiet Repair `12 moved / 10ms / 100.0% cohesion` vs Aligned Full Re-Solve `365 -> 205 moved / 47ms / 100.0% cohesion` (`17.08x` reduction, Valid=`True`).
  - `destination_240` (`seed=42`): Quiet Repair `17 moved / 5ms / 100.0% cohesion` vs Aligned Full Re-Solve `215 -> 119 moved / 13ms / 100.0% cohesion` (`7.00x` reduction, Valid=`True`).
  - `destination_240` (`seed=101`): Quiet Repair `17 moved / 6ms / 100.0% cohesion` vs Aligned Full Re-Solve `215 -> 119 moved / 14ms / 100.0% cohesion` (`7.00x` reduction, Valid=`True`).
  - `destination_240` (`seed=202`): Quiet Repair `21 moved / 6ms / 100.0% cohesion` vs Aligned Full Re-Solve `230 -> 120 moved / 14ms / 100.0% cohesion` (`5.71x` reduction, Valid=`True`).
- **Verification**:
  - `python tools/gate.py`: `Contract Check: PASS` (4/4 fixtures), `Validator Isolation: PASS`, `Unit Tests: PASS` (`Ran 20 tests in 0.746s`, `OK`).
  - `python tools/invoke_local.py contract/fixtures/change_late_rsvp.json`: exit code `0`, `contract_valid=true`, `moved_guests=6` vs `aligned_moved_guests=14` (`2.33x` reduction).
  - `python tools/invoke_local.py --preset nri_ballroom_400`: exit code `0`, `contract_valid=true`, `moved_guests=12` vs `aligned_moved_guests=193` (`16.08x` reduction).
