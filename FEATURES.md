# FEATURES.md — Structured Feature Gate Ledger

Never mark any feature `PASS` until `python tools/gate.py` exits `0` with real passing test output.

| ID | Slice | Lane | Feature | Verification | Status |
|---|---|---|---|---|---|
| F0.1 | Slice 0 | Shared | Repo harness & frozen contract (`contract/schema.json`, fixtures, `check_contract.py`, `gate.py`) | `python tools/gate.py` (4 fixtures validated) | PASS |
| F1.1 | Slice 1 | Backend | `engine/model.py` constants & immutable disruption metadata helpers | `python tools/gate.py` (`tests/test_validator.py`) | PASS |
| F1.2 | Slice 1 | Backend | `engine/hungarian.py` pure-Python Kuhn-Munkres table-label aligner | `python tools/gate.py` (`test_hungarian_symmetry_invariance`) | PASS |
| F1.3 | Slice 1 | Backend | `engine/validator.py` independent H1–H6 + conservation + audit validator | `python tools/gate.py` (8/8 mutations + AST isolation) | PASS |
| F1.4 | Slice 1 | Backend | `engine/venue_gen.py` deterministic 400-guest NRI, 240-guest Destination, and Unsolvable Overload generators | `python tools/gate.py` (saturation + schema checks) | PASS |
| F1.5 | Slice 1 | Backend | `tests/test_validator.py` saturation, 8/8 mutation checks, symmetry invariance, schema conformance, AST isolation | `python tools/gate.py` (exit code 0, all tests pass) | PASS |
| F2.1 | Slice 2 | Backend | `engine/solver.py` L0–L3 escalation ladder | `python tools/gate.py` | PASS |
| F2.2 | Slice 2 | Backend | `engine/solver.py` L4 honest Blocker Diagnostics + 3 override previews | `python tools/gate.py` | PASS |
| F2.3 | Slice 2 | Backend | `engine/templates.py` & `engine/changesheet.py` | `python tools/gate.py` | PASS |
| F3.1 | Slice 3 | Backend | `engine/baseline.py` quality-only full re-solve | `python tools/gate.py` | PASS |
| F3.2 | Slice 3 | Backend | `tests/test_bench.py` 3-seed benchmark vs aligned baseline | `python tools/gate.py` | PASS |
| FA.1 | Slice A | AWS | `lambda/handler.py` + `template.yaml` + LocalStack/SAM setup | `python tools/gate.py` + `lambda_handler` smoke test | PASS (Local) |
| F4.1 | Slice 4 | Frontend | `/web` 3D hall, Battle Mode, split Floor Plan & Insights, `DisruptionBuilder` | `npm --prefix web run lint && npm --prefix web run build` | PASS |
| F5.1 | Slice 5 | All | End-to-end Amplify <-> Lambda Function URL integration | End-to-end browser & API verification | PENDING |
| F6.1 | Slice 6 | AWS (Optional) | Standard Step Functions parallel workflow | Step Functions execution test | PENDING |
