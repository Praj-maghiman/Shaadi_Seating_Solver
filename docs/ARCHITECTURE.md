# System Architecture

Shaadi Seating Solver separates **deterministic constraint optimization** (pure Python 3.12 standard library in `engine/`), **independent plan verification** (`engine/validator.py`), **frozen JSON contracts** (`contract/schema.json`), and **interactive 3D simulation** (`web/`).

---

## 1. Current Implemented Architecture

```mermaid
flowchart TB
    subgraph UI["Presentation & 3D Simulation Layer (web/)"]
        APP["React 19 + TypeScript + Zustand Store"]
        THREE["Three.js / React Three Fiber 3D Venue"]
        SIM["Simulation Adapter (Layout, Seat Allocator, A* / Aisle Pathfinding)"]
        HUNG_FE["Hungarian Table Aligner (TypeScript Port)"]
        API["Dual-Mode API Client (web/src/api.ts)"]
    end

    subgraph DATA["Local Fixture Mode (VITE_API_URL unset)"]
        MOCK["web/src/mocks/*.json & contract/fixtures/*.json"]
    end

    subgraph ENGINE["Core Python Stdlib Engine (engine/)"]
        PIPE["engine/pipeline.py (execute_repair_pipeline)"]
        SOLV["engine/solver.py (L0-L4 Quiet Repair)"]
        BASE["engine/baseline.py (Quality-Only Full Re-Solve)"]
        VAL["engine/validator.py (AST-Isolated H1-H6 Validator)"]
        HUNG["engine/hungarian.py (O(n^3) Kuhn-Munkres)"]
        TPL["engine/templates.py & changesheet.py"]
    end

    APP --> API
    APP --> SIM
    SIM --> THREE
    SIM --> HUNG_FE
    API -->|"Mock Mode"| MOCK
    PIPE --> SOLV
    PIPE --> BASE
    PIPE --> VAL
    SOLV --> TPL
    VAL --> HUNG
```

---

## 2. Module Responsibilities & Boundaries

| Layer | Module | Responsibility | Isolation / Constraints |
|---|---|---|---|
| **Contract** | `contract/schema.json` | JSON Schema Draft 2020-12 defining `VenueState`, `DisruptionRequest`, `RepairResponse` | Enforced by `tools/check_contract.py` & `tools/gate.py` |
| **Model** | `engine/model.py` | Zone/disruption/override constants, soft-cost weights, immutable disruption metadata application | Leaf module (`copy`, `typing` only) |
| **Solver** | `engine/solver.py` | L0–L4 Quiet Repair escalation ladder, causal audit ordering (`_causal_order_records`), L4 override dry-runs | Zero third-party dependencies |
| **Baseline** | `engine/baseline.py` | Quality-only full re-solve (`move_weight=0`) + `naive_manual_repair` comparison helper | Independent from `solver.py` |
| **Validator** | `engine/validator.py` | Hard rules H1–H6, `H1_TABLE_TAMPER`, `GUEST_CONSERVATION`, `AUDIT_COMPLETENESS` | **AST-isolated**: zero imports from `solver` or `baseline` |
| **Aligner** | `engine/hungarian.py` | Pure-Python $O(n^3)$ Kuhn-Munkres bipartite matching for table-label alignment | Leaf module (`typing` only) |
| **Explainability** | `engine/templates.py`, `engine/changesheet.py` | Deterministic `AuditCard` templates and floor `UsherChangeRow` instructions | Zero LLM prose |
| **Pipeline** | `engine/pipeline.py` | Single AWS-ready entrypoint `execute_repair_pipeline`, raising `InvalidPlanError` if a `SOLVED` plan fails validation | Invokable via `tools/invoke_local.py`, `tools/local_server.py`, and `lambda/handler.py` |
| **Frontend** | `web/src/` | 3D venue (`hall_3d`), Battle Mode (`compare`), dedicated 2D `floor_plan`, dedicated `insights`, `DisruptionBuilder`, instanced crowd, selective LOD | Consumes `RepairResponse` unchanged |

---

## 3. Request & Response Execution Flow

```mermaid
sequenceDiagram
    participant User as Planner (Browser UI)
    participant API as web/src/api.ts
    participant Pipe as engine/pipeline.py
    participant Solver as engine/solver.py
    participant Base as engine/baseline.py
    participant Val as engine/validator.py

    User->>API: Select Preset / Apply Override
    API->>Pipe: DisruptionRequest + Original Seating (v1)
    Pipe->>Solver: repair_plan(v1, disruptions, overrides)
    Solver-->>Pipe: status, Repaired Seating (v2), AuditCards, UsherSheet
    Pipe->>Base: solve_quality_baseline(v1, disruptions, seed=42)
    Base-->>Pipe: Full Re-Solve State
    Pipe->>Val: validate_plan(quiet_repair, is_baseline=False)
    Val-->>Pipe: ValidationReport (0 violations or InvalidPlanError)
    Pipe->>Val: validate_plan(baseline, is_baseline=True)
    Val-->>Pipe: ValidationReport (Hungarian-aligned moved_guests)
    Pipe-->>API: RepairResponse JSON
    API-->>User: 3D Quiet Repair Playback / Battle Mode / Blocker Diagnostics
```

---

## 4. Two-Layer Frontend Animation Separation

The 3D frontend separates simulation state into two strictly isolated layers:

- **Layer A — Solver-Driven Simulation:** Controls actual table assignments, guest relocations (`MOVE`), new arrivals (`SEAT_NEW`), cancellations (`CANCELLED`), reserve flex table activations, and Algorithm Battle Mode. Driven strictly by `RepairResponse` and `VenueState`.
- **Layer B — Ambient Wedding Activity:** Controls the Bride & Groom, Wedding Photographer, Waiters, and table conversation gestures. Layer B never alters guest counts, seating assignments, or solver metrics.

---

## 5. Local Serverless & Planned AWS Cloud Architecture

The backend engine is pure Python 3.12 stdlib with a working Lambda handler ([`lambda/handler.py`](../lambda/handler.py)), SAM template ([`template.yaml`](../template.yaml)), and LocalStack + Finch compose setup ([`docker-compose.localstack.yml`](../docker-compose.localstack.yml)) for local emulation. Live cloud deployment to AWS is pending (see [AWS_DEPLOYMENT.md](AWS_DEPLOYMENT.md) and [LOCAL_SAM_LOCALSTACK.md](LOCAL_SAM_LOCALSTACK.md)).
