# STATE.md — Project Progress Tracker

## Current Slice
- **SLICE 0 (Repo Harness & Frozen Contract)**: **IN PROGRESS**
- Scope: Repository structure, `AGENT_RULES.md`, `STATE.md`, frozen `contract/schema.json`, golden fixtures, `tools/check_contract.py`, `tools/gate.py`, and stub `tools/invoke_local.py`.

## Backend Lane (`/engine`, `/tests`)
- Status: Scaffolded (`engine/__init__.py`, `tests/__init__.py`).
- Pending (Slice 1): Independent H1–H6 `engine/validator.py`, quiet-repair solver, full re-solve baseline, and 400-guest `seed=42` venue generator.

## AWS Lane (`/infra`, `/lambda`)
- Status: Scaffolded (`lambda/__init__.py`, `infra/.gitkeep`).
- Pending (Slice A2): `lambda/handler.py`, DynamoDB state persistence, and `tools/invoke_local.py` wiring.

## Frontend Lane (`/web`)
- Status: Scaffolded (`web/.gitkeep`).
- Pending (Slice F1): React UI rendering `VenueState`, `RepairResponse` (`quiet_repair` vs `full_resolve_baseline`), audit cards, usher change sheet, and Blocker Panel (`result_blocker.json`).

## Shared Contract Status (`/contract`)
- `contract/schema.json`: Frozen JSON Schema for `VenueState`, `DisruptionRequest`, and `RepairResponse`.
- `contract/fixtures/venue_v1.json`: 6-table, 42-guest golden fixture (saturated HEATED zone, wheelchair+caregiver atomic pair, pinned VIPs, flex household, 2 exclusions).
- `contract/fixtures/change_late_rsvp.json`: Late RSVP (+6 Kapoor family) + warm-table feud disruption request.
- `contract/fixtures/result_v2.json`: `SOLVED` `RepairResponse` with 2 template audit cards, usher change sheet, and high-churn baseline.
- `contract/fixtures/result_blocker.json`: `UNSOLVABLE` `RepairResponse` with 3 override previews for Frontend Blocker Panel.

## Known Issues
- None. Solver, validator, AWS infrastructure, and React UI are intentionally deferred to Slices 1+ per Slice 0 scope.

## Next Actions
1. Verify all Slice 0 files pass `python tools/gate.py` with exit code 0.
2. Mark Slice 0 complete and begin Slice 1 (Backend validator + quiet-repair engine).
