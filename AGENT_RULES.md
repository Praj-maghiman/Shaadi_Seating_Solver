# AGENT_RULES.md — Shaadi Seating Solver (Quiet-Repair Engine)

## 1. Repository Lanes & Ownership
- BACKEND (/engine, /tests): Pure Python 3.12 stdlib solver, validator, baseline, fixtures tests.
- AWS (/infra, /lambda): Lambda handler wrapper, DynamoDB/SAM/CDK deployment scripts.
- FRONTEND (/web): React UI consuming frozen /contract JSON shapes only.
- SHARED (/contract): Frozen JSON Schema (schema.json) and golden fixtures.

## 2. Hard Rules (Non-Negotiable)
1. Stdlib Only: /tools, /engine, /lambda, /tests MUST use Python 3.12 standard library ONLY (zero pip installs).
2. Validator Isolation: engine/validator.py MUST NEVER import solver or baseline modules (enforced by AST gate).
3. Fixed Templates Only: Audit trail cards and usher rows use deterministic fixed templates; no free-form LLM prose.
4. Zero Hard Violations (H1-H6):
   - H1: Table capacity never exceeded.
   - H2: Wheelchair + caregiver atomic pairs stay together at accessible tables within max_wheelchairs.
   - H3: Elders seated in HEATED tables (unless allow_main_hall_elder override is active).
   - H4: Exclusions (feuds) never share the same table.
   - H5: Pinned VIP households remain on assigned tables (unless allow_unpin_non_elder override is active).
   - H6: Atomic units are never split across tables.
5. Never Weaken Tests: Do not relax assertions, skip failing tests, or edit golden fixtures to hide bugs.
6. Contract Discipline: Any schema change requires explicit cross-lane approval and passing check_contract.py.

## 3. Execution Loop (Gather -> Act -> Verify)
- Gather: Read STATE.md, contract/schema.json, and relevant tests before editing.
- Act: Make minimal, stdlib-only, lane-scoped changes preserving comments and contract invariants.
- Verify: Run python tools/gate.py after every change; fix until exit code is 0.

## 4. Verification Commands
- Full Gate:        python tools/gate.py
- Contract Check:   python tools/check_contract.py
- Unit Tests:       python -m unittest discover -s tests -v
- Local Invoke:     python tools/invoke_local.py contract/fixtures/change_late_rsvp.json

## 5. Slice Definition & Handoff
- Slice 0: Repo harness, frozen contract, golden fixtures, gate & stub CLI (no real solver/AWS/UI).
- Slice 1+: Backend quiet-repair solver, baseline, 400-guest seed=42 venue, independent H1-H6 validator.
- Slice A2+: AWS Lambda handler wiring in lambda/handler.py and infra/ deployment.
- Slice F1+: Frontend React UI wired to RepairResponse and Blocker Panel.
- Every PR/slice handoff MUST update STATE.md and paste clean python tools/gate.py output.
- Zero exceptions to stdlib-only, validator isolation, or H1-H6 guarantees.
