# CLAUDE.md — Agent Harness Instructions

Non-negotiable rules live in [AGENT_RULES.md](AGENT_RULES.md): Python 3.12 stdlib only in `/engine`, `/lambda`, `/tools`, `/tests`; never edit `/contract/schema.json` or `/contract/fixtures/*.json`; `engine/validator.py` must never import solver or baseline; zero H1–H6 violations; never weaken tests.

## 5-Step Agent Harness Loop

Every session MUST execute these five steps in order:

1. **ORIENT**: Read `CLAUDE.md`, `CONTEXT.md`, `FEATURES.md`, and the tail of `LOG.md` (plus `STATE.md` and `contract/schema.json` when touching contract data).
2. **SELECT**: Pick ONLY the next `PENDING` slice in `FEATURES.md`. Do not jump ahead across slices or touch files outside the slice's lane boundaries.
3. **ACT**: Make the smallest clean change inside lane boundaries (`/engine`+`/tests` for Backend, `/lambda`+`/infra` for AWS, `/web` for Frontend). Preserve existing comments and frozen contract shapes.
4. **VERIFY**: Run `python tools/gate.py` after changes and paste the real, unedited command output. Never mark any feature `PASS` without an exit code `0` gate run with real passing tests.
5. **RECORD**: Update `FEATURES.md` statuses, update `STATE.md`, and append a dated session entry to `LOG.md`.

## 2-Failure Stop Rule

If `python tools/gate.py` (or a slice verification command) fails **twice in a row** on the same root cause:
- **STOP** making speculative edits.
- Append the exact error output and your root-cause hypothesis to `LOG.md`.
- Report the blocker and ask the human for guidance before continuing.

## Lane Map

- **Backend**: `engine/` and `tests/` (stdlib only; `engine/validator.py` isolated from `solver`/`baseline`).
- **AWS**: `lambda/` and `infra/` (Python 3.12 Lambda Function URL + DynamoDB + Amplify).
- **Frontend**: `web/` (React UI consuming frozen `contract/schema.json` shapes).
- **Shared (Frozen)**: `contract/schema.json`, `contract/fixtures/*.json`, `tools/`.
