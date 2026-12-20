<div align="center">

# Shaadi Seating Solver

### *Keep the celebration going. Move fewer guests.*

**A Disruption-Minimizing Wedding Seating Optimization System with Deterministic Constraint Repair and Interactive 3D Simulation**

[![AWS Bharat Build](https://img.shields.io/badge/AWS_Bharat_Build-Winter_Hacks-FF9900?style=for-the-badge&logo=amazonaws&logoColor=white)](https://www.wemakedevs.org/aws/winter)
[![Backend Tests](https://img.shields.io/badge/Backend_Gate-26%2F26_Passing-059669?style=for-the-badge)](#testing-and-validation)
[![Python](https://img.shields.io/badge/Python_3.12-Stdlib_Only-3776AB?style=for-the-badge&logo=python&logoColor=white)](#technology-stack)
[![React](https://img.shields.io/badge/React_19-TypeScript-61DAFB?style=for-the-badge&logo=react&logoColor=black)](#technology-stack)
[![Three.js](https://img.shields.io/badge/Three.js-Interactive_3D-000000?style=for-the-badge&logo=threedotjs&logoColor=white)](#3d-simulation-engineering)

[Architecture](#system-architecture) • [Benchmark Results](#measurable-impact) • [3D Showcase](#interactive-product-demonstration) • [AWS Integration](#aws-services-and-cloud-integration) • [Getting Started](#getting-started)

---

**400 guests** · **6 unexpected arrivals + 1 family conflict** · **12 existing guests relocated** · **181 fewer movements than a full re-solve (93.8% reduction)**

<br/>

<img src="docs/images/hero-ballroom.png" alt="Shaadi Seating Solver 3D Wedding Ballroom" width="100%" />

</div>

---

## The Problem

A winter wedding reception is minutes from starting. Four hundred guests are already seated across 44 round tables: grandparents are placed in the heated indoor section, wheelchair users are seated at accessible tables with their caregivers, and conflicting relatives are separated.

Then six unexpected guests arrive—including an elder and a wheelchair user—and a new family conflict requires separating two guests currently sharing a heated table.

A traditional optimizer that re-solves the entire hall from scratch can produce a mathematically valid plan, but at a high operational cost: **hundreds of already seated guests are forced to move**. That invalidates printed place cards, disrupts elderly and mobility-assisted guests, and overwhelms floor ushers.

Built for the **[AWS Bharat Build — Winter Hacks](https://www.wemakedevs.org/aws/winter)** *Shaadi Seating Solver* challenge, this project repairs last-minute disruptions while leaving the vast majority of the celebration undisturbed.

---

## Our Solution: Quiet Repair

**Quiet Repair** treats an existing seating plan as an operational commitment rather than a blank slate:

1. **Ingests** the Original Seating (`VenueState`) and incoming `DisruptionRequest` (late RSVPs, exclusions, heater failures, or cancellations).
2. **Isolates** only the affected tables and rule violations.
3. **Escalates progressively** through a bounded L0–L4 repair ladder, stopping at the lowest-disruption valid fix.
4. **Independently validates** every solved plan against all hard rules (`H1`–`H6`), guest conservation, and audit coverage.
5. **Explains every move** using deterministic template `AuditCard` records and copyable `UsherChangeRow` floor instructions.
6. **Visualizes the outcome** in an interactive Three.js wedding reception alongside a synchronized **Algorithm Battle Mode** comparing Quiet Repair against our implemented **Full Re-Solve** baseline.

| Capability | Manual Planning | Full Re-Solve Baseline (Implemented) | Quiet Repair (Ours) |
|---|---|---|---|
| **Disruption to Seated Guests** | Ad-hoc, error-prone | High (regenerates full hall) | **Minimal** (bounded local repair) |
| **Hard Constraint Guarantees (`H1`–`H6`)** | Easy to miss under pressure | Enforced | **Independently verified (0 violations)** |
| **Infeasibility Handling** | Guesswork | Fails silently or returns invalid | **Pinpoints exact deficits + simulates 3 overrides** |
| **Floor Usher Instructions** | Handwritten / verbal | Full hall re-assignment | **Targeted `MOVE` / `SEAT_NEW` / `REMOVE` sheet** |
| **Determinism & Auditability** | None | Seeded re-solve | **100% deterministic + causal `AuditCard` trail** |

---

## Measurable Impact

All benchmarks below are reproducible from [`tests/benchmark_results.json`](tests/benchmark_results.json) using synthetic venue scenarios in [`engine/venue_gen.py`](engine/venue_gen.py). Full multi-seed data is documented in [`docs/BENCHMARKS.md`](docs/BENCHMARKS.md).

| Scenario (Synthetic) | Original Guests | Disruption Type | Full Re-Solve (Raw $\rightarrow$ Aligned) | Quiet Repair Moved | Movements Avoided | Reduction (%) | Violations | Solver Time |
|---|---|---|---|---|---|---|---|---|
| **NRI Ballroom (`seed=42`)** | `400` | `+6` Late RSVP + Feud | `364` $\rightarrow$ `193` | **`12`** | **`181`** | **93.8%** | `0` | `7 ms` |
| **NRI Ballroom (`seed=101`)** | `400` | `+6` Late RSVP + Feud | `367` $\rightarrow$ `195` | **`12`** | **`183`** | **93.8%** | `0` | `6 ms` |
| **NRI Ballroom (`seed=202`)** | `400` | `+6` Late RSVP + Feud | `365` $\rightarrow$ `205` | **`12`** | **`193`** | **94.1%** | `0` | `6 ms` |
| **Destination Banquet (`seed=42`)** | `240` | Heater Failure (`T07`, `T08`) | `215` $\rightarrow$ `119` | **`17`** | **`102`** | **85.7%** | `0` | `5 ms` |
| **Destination Banquet (`seed=101`)** | `240` | Heater Failure (`T07`, `T08`) | `215` $\rightarrow$ `119` | **`17`** | **`102`** | **85.7%** | `0` | `5 ms` |
| **Destination Banquet (`seed=202`)** | `240` | Heater Failure (`T07`, `T08`) | `230` $\rightarrow$ `120` | **`21`** | **`99`** | **82.5%** | `0` | `5 ms` |
| **Warm-Zone Overload (`seed=42`)** | `100` | `+2` Wheelchair Elder Pair | `UNSOLVABLE` | `UNSOLVABLE` $\rightarrow$ **`4`** *(with override)* | — | — | `0` | — |

$$\text{Movement Reduction (\%)} = \frac{\text{Aligned Baseline Moves} - \text{Quiet Repair Moves}}{\text{Aligned Baseline Moves}} \times 100$$

> **Fair Comparison & Disclosure:**
> - **Raw vs. Hungarian-Aligned Moves:** Because a full re-solve can swap equivalent table labels (e.g., placing the same 10 guests at `T07` instead of `T03`), [`engine/hungarian.py`](engine/hungarian.py) computes the optimal $O(n^3)$ Kuhn-Munkres table-ID alignment before counting moved existing guests (`364` raw $\rightarrow$ `193` aligned on `nri_ballroom_400` `seed=42`). Newly arriving guests (`+6`) are tracked separately from existing guest relocations (`12`).
> - **Heuristic Trade-Off:** On `destination_240` (`seed=202`), the simpler `naive_manual_repair` helper in `engine/baseline.py` finds a valid solution with `15` aligned (`17` raw) moves vs. Quiet Repair's `21` moves due to Quiet Repair's soft-cost weighting and candidate pruning.
> - **Timing:** Solver times (`5–7 ms`) measure pure Python optimization runtime, separate from API latency or 3D rendering.

---

## Interactive Product Demonstration

### Algorithm Battle Mode — Synchronized 3D Comparison

<img src="docs/images/algorithm-comparison.png" alt="Algorithm Battle Mode comparing Full Re-Solve vs Quiet Repair" width="100%" />

*Side-by-side synchronized 3D replay on the 400-guest NRI Ballroom: **Full Re-Solve (Aligned)** on the left relocates **193 guests** across the hall, while **Quiet Repair** on the right relocates **12 guests** with **0 violations** (`93.8%` reduction).*

<table>
  <tr>
    <td width="50%">
      <img src="docs/images/quiet-repair.png" alt="Quiet Repair Movement View" width="100%" />
      <p align="center"><strong>Quiet Repair &amp; Flex Activation</strong><br/><sub>Targeted movement trails show only the 3 affected tables (<code>T04</code>, <code>T05</code>) and newly activated Reserve Flex Table <code>T43</code>.</sub></p>
    </td>
    <td width="50%">
      <img src="docs/images/heater-failure.png" alt="Destination Banquet Heater Failure" width="100%" />
      <p align="center"><strong>Destination Banquet Heater Failure</strong><br/><sub>Outdoor terrace theme (240 guests) visualizing patio heater failure on <code>T07</code>/<code>T08</code> and elder evacuation to heated tables.</sub></p>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <img src="docs/images/blocker-diagnostics.png" alt="Warm-Zone Overload Blocker Diagnostics" width="100%" />
      <p align="center"><strong>Honest Blocker Diagnostics (L4)</strong><br/><sub>When strict <code>H1</code>–<code>H6</code> rules cannot be met, Quiet Repair preserves Original Seating and previews 3 policy overrides.</sub></p>
    </td>
    <td width="50%">
      <img src="docs/images/wedding-moments.png" alt="Wedding Moments Close-Up" width="100%" />
      <p align="center"><strong>Living Venue &amp; Wheelchair Seating</strong><br/><sub>Close-up of Heated Indoor table with patio heater, place settings, and wheelchair seating.</sub></p>
    </td>
  </tr>
</table>

<details>
<summary><strong>View 2D Operational Floor Plan Fallback</strong></summary>

<br/>
<img src="docs/images/floor-plan.png" alt="2D Operational Floor Plan" width="100%" />

</details>

---

## A Real Scenario Walkthrough (`nri_ballroom_400`, `seed=42`)

1. **Before the Disruption:** 400 guests are seated across 44 tables (`119/120` heated seats occupied; `T04` holds `Kulkarni` wheelchair pair + `Bansal Youth Flex` (3) + `Bhatia Friends` (4); `T05` holds `Verma` + `Mehra Family` (5); Reserve Flex Tables `T43` and `T44` are empty).
2. **What Changed:** `Kapoor Family` (`+6` guests, `7` seat-equiv including an elder wheelchair user) arrives late, and a new exclusion (`Uncle Verma vs Uncle Mehra`) is added on heated table `T05`.
3. **How the Solver Responded (`AUD_001`–`AUD_005`):**
   - `AUD_001`: Moved flex unit `Bansal Youth Flex` (`3` guests) from `T04` to Reserve Flex Table `T43`.
   - `AUD_002`: Relocated `Mehra Family` (`5` guests) from `T05` to `T43` to resolve the `Verma` vs. `Mehra` exclusion.
   - `AUD_003`: Relocated `Bhatia Friends` (`4` guests) from `T04` into the newly freed capacity on `T05`.
   - `AUD_004` &amp; `AUD_005`: Seated `Kapoor Family` (`U_KAPOOR_1` + `U_KAPOOR_2`, `6` guests) together at heated, accessible `T04`.
4. **Final Outcome:** `12` existing guests moved (`3` units across `3` tables), `6` new guests seated, `100.0%` family cohesion, `0` hard rule violations.

```mermaid
flowchart LR
    D1["+6 Kapoor Family (Wheelchair + Elder)"] --> T04["T04 (Mandap Heated 4)"]
    D2["Feud: Verma vs Mehra"] --> T05["T05 (Mandap Heated 5)"]
    T04 -->|"Evict Flex (3)"| T43["T43 (Reserve Flex Opened)"]
    T05 -->|"Split Feud (5)"| T43
    T04 -->|"Evict Standard (4)"| T05
```

> **Heater Failure Example (`destination_240`, `seed=42`):** When patio heaters fail at `T07` and `T08` (downgrading them to `ENTRANCE_DRAUGHTY`), elder/caregiver units `Mittal Family` (`4`) and `Malhotra Family` (`3`) are evacuated to `T05` and `T01` by moving two flex units (`Mukherjee Family` `5` and `Chatterjee Family` `5`) to Reserve Flex Table `T25` (`17` existing guests moved vs. `119` aligned in Full Re-Solve).

---

## Core Innovation

### Progressive Repair Escalation (`L0`–`L4`)

| Level | Trigger Condition | Action | Wedding Example |
|---|---|---|---|
| **L0 — Direct Slack** | Displaced unit fits in a valid table with existing slack | Place directly | Seat a late couple at an open Main Hall table |
| **L1 — 1-Hop Eviction** | Priority table is full | Evict movable flex/non-elder unit to slack | Move youth friends from `HEATED` to `MAIN_HALL` |
| **L2 — Flex / 2-Hop Chain** | `MAIN_HALL` slack is insufficient | Activate `is_flex_table` or run 2-hop ejection | Open `T43` Reserve Flex table for evicted units |
| **L3 — Controlled Split** | Single-table placement fails | Split `is_atomic=False` household across `adjacent_ids` | Seat parents and adult cousins at adjacent tables |
| **L4 — Blocker Diagnostics** | Strict `H1`–`H6` rules are infeasible | Return `UNSOLVABLE` + simulate 3 policy overrides | Report exact `3`-seat / `1`-wheelchair deficit |

```mermaid
flowchart TD
    IN["Disrupted Units"] --> L0{"L0: Direct Slack?"}
    L0 -->|Yes| VAL["Independent Validator (H1-H6)"]
    L0 -->|No| L1{"L1: 1-Hop Eviction?"}
    L1 -->|Yes| VAL
    L1 -->|No| L2{"L2: Flex Open / 2-Hop?"}
    L2 -->|Yes| VAL
    L2 -->|No| L3{"L3: Adjacent Split?"}
    L3 -->|Yes| VAL
    L3 -->|No| L4["L4: Return UNSOLVABLE + 3 Override Previews"]
```

### Independent Validation, Hungarian Alignment & Explainability

- **AST-Isolated Validator ([`engine/validator.py`](engine/validator.py)):** Enforced by `tools/gate.py` to have zero imports from `solver` or `baseline`. Recomputes seat equivalents from `guests[gid].is_wheelchair`, checks `H1_TABLE_TAMPER`, `GUEST_CONSERVATION`, and `AUDIT_COMPLETENESS`. If `SOLVED` fails validation, `execute_repair_pipeline` raises `InvalidPlanError`.
- **Hungarian Table Alignment ([`engine/hungarian.py`](engine/hungarian.py)):** Pure-Python $O(n^3)$ Kuhn-Munkres matching prevents baseline churn inflation from arbitrary table-ID permutations.
- **Zero-LLM Deterministic Explainability ([`engine/templates.py`](engine/templates.py), [`engine/changesheet.py`](engine/changesheet.py)):** Generates fixed-template `AuditCard` records and copyable `UsherChangeRow` instructions.

---

## Seating Constraints & Venue Zones

| Rule | Classification | Meaning & Enforcement |
|---|---|---|
| **`H1`** (`H1_CAPACITY`, `H1_WHEELCHAIR_CAP`, `H1_TABLE_TAMPER`) | Hard | `sum(seat_equiv) <= capacity` (wheelchair=`2`, standard=`1`), `wheelchairs <= max_wheelchairs`, and no table metadata tampering |
| **`H2`** (`H2_ACCESSIBLE`) | Hard | Wheelchair guests require `is_accessible=True` (unless `activate_flex_accessible=True` on flex tables) |
| **`H3`** (`H3_ELDER_DRAUGHT`) | Hard | No elder (`is_elder=True`) may sit at an `ENTRANCE_DRAUGHTY` table |
| **`H4`** (`H4_EXCLUSION`) | Hard | No active exclusion pair `(guest_a, guest_b)` shares a `table_id` |
| **`H5`** (`H5_CAREGIVER`) | Hard | Guests with `caregiver_id != null` must share a `table_id` with their caregiver |
| **`H6`** (`H6_PINNED`) | Hard | `is_pinned=True` households keep original `table_id` (unless `allow_unpin_non_elder=True` and non-elder/non-wheelchair) |

- **Four Venue Sections:** **Heated Indoor** (`HEATED`, stage-front amber zone), **Main Hall** (`MAIN_HALL`, central dining & aisles), **Near Entrance / Draughty** (`ENTRANCE_DRAUGHTY`, cool blue zone enforcing `H3`), and **Reserve Flex Tables** (`is_flex_table=True`, overflow alcove whose reserve status is tracked independently of thermal zone).

---

## System Architecture

```mermaid
flowchart TB
    subgraph FE["Frontend & 3D Simulation (web/)"]
        UI["React 19 + TypeScript + Zustand"]
        R3F["Three.js / React Three Fiber 3D Venue"]
        SIM["Simulation Adapter, Pathfinding & Hungarian Port"]
        API["Dual-Mode Client (web/src/api.ts)"]
    end

    subgraph LOCAL["Local Fixture Mode (Active Default)"]
        FIX["contract/fixtures/*.json & web/src/mocks/*.json"]
    end

    subgraph PY["Core Python 3.12 Stdlib Engine (engine/)"]
        PIPE["pipeline.py (execute_repair_pipeline)"]
        SOL["solver.py (L0-L4 Quiet Repair)"]
        BAS["baseline.py (Full Re-Solve)"]
        VAL["validator.py (AST-Isolated H1-H6)"]
        HUN["hungarian.py (O(n^3) Aligner)"]
    end

    UI --> API
    UI --> SIM
    SIM --> R3F
    API -->|"VITE_API_URL unset"| FIX
    PIPE --> SOL
    PIPE --> BAS
    PIPE --> VAL
    VAL --> HUN
```

See [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) for the full module breakdown and sequence diagram.

---

## AWS Services & Cloud Integration

| AWS Service | Responsibility | Implementation Status |
|---|---|---|
| **AWS Lambda (Python 3.12)** | Runs `execute_repair_pipeline` & `get_preset` (zero third-party deps) | **Handler Implemented** (`lambda/handler.py` + `template.yaml`) |
| **AWS Amplify** | Hosts the React + Three.js static SPA (`web/dist/`) | **Frontend Ready / Hosting Pending** (`VITE_API_URL` supported) |
| **AWS Step Functions** | Orchestrates parallel/staged solver workflows | **Planned** (emulated via LocalStack) |
| **Amazon DynamoDB** | Versioned event state persistence (`event_id`, `version`) | **LocalStack / SAM Ready** (`template.yaml` + `DYNAMODB_TABLE`) |
| **Amazon CloudWatch** | Execution logging & diagnostics | **Planned** |

> **Honest Status:** When `VITE_API_URL` is unset, [`web/src/api.ts`](web/src/api.ts) proxies `/api` to the local Python solver (`python tools/local_server.py` or `sam local start-api --port 8000`) for user-entered disruptions, falling back to local mock fixtures for unmodified preset samples. When `VITE_API_URL` is configured (AWS Lambda or LocalStack), it sends live `GET ?preset=...` and `POST /` requests and displays `Connecting...`, `AWS Connected`, or `Connection Failed` without silently falling back to mocks. See [`docs/AWS_DEPLOYMENT.md`](docs/AWS_DEPLOYMENT.md) and [`docs/LOCAL_SAM_LOCALSTACK.md`](docs/LOCAL_SAM_LOCALSTACK.md).

---

<details>
<summary><strong>Algorithm & Engineering Deep Dive (Complexity, Objective & Determinism)</strong></summary>

- **Objective Function `J` (`engine/model.py`):** Minimizes weighted disruption (`move_flex_guest=1.0`, `move_standard_guest=2.5`, `open_flex_table=1.5`, `underfilled_table=3.0`, `elder_main_hall=4.0`, `split_adjacent=6.0`, `split_non_adjacent=12.0`).
- **Bounded Heuristic Search (`engine/solver.py`):** Prunes eviction candidates (`movable_uids[:8]`, `ev_sets[:15]`) and bounds ejection depth to 2 hops for sub-10ms latency; does not claim global optimality.
- **Hungarian Complexity (`engine/hungarian.py`):** $O(n^3)$ Kuhn-Munkres matching where $n = \max(|\text{tables}_{v1}|, |\text{tables}_{v2}|)$.
- **Cross-Process Determinism:** Verified byte-for-byte identical JSON (`360,125` bytes across all 3 presets) for `PYTHONHASHSEED=0..3` in `tests/test_bench.py`.
- Full technical notes in [`docs/ALGORITHMS.md`](docs/ALGORITHMS.md).

</details>

---

## 3D Simulation Engineering

The 3D venue in `web/src/scene/` visualizes backend `VenueState` and `RepairResponse` decisions without altering solver outputs:

- **Hybrid Character Rendering (`web/src/characters/`):** Combines an 8-draw-call `THREE.InstancedMesh` stationary crowd (`InstancedSeatedCrowd.tsx`) with a selective LOD manager (`CharacterLODManager.ts`, max `8` LOD 0 + `16` LOD 1) that renders moving/selected female guests using rigged `Michelle.glb` (`SkeletonUtils.clone` + `THREE.AnimationMixer`) and articulated procedural characters for male, elder, wheelchair, and stage/staff actors.
- **Instanced Furniture & Tables:** All 440 Chiavari chairs & place settings (`InstancedChairsAndProps.tsx`) and 44 dining tables & centerpieces (`InstancedTablesAndDecor.tsx`) are batched via `THREE.InstancedMesh`.
- **Six Visualization Lenses & Two-Layer Separation:** `Natural` (zero debug clutter), `Temperature`, `Accessibility`, `Constraints`, `Movement`, and `Capacity`, plus `Wedding Moments` and `Cinematic Tour` cameras.

| Rendering Metric (400-Guest Ballroom, `?perf=1`) | Unbatched Scene | Instanced & LOD Scene | Reduction |
|---|---|---|---|
| **Draw Calls** | `6,246` | **`258–261`** | **-95.8%** |
| **Geometries** | `877` | **`274`** | **-68.8%** |

> *Measured in headless software-rendered Chromium (CPU SwiftShader/ANGLE, `1–2 FPS` due to CPU rasterization of ~470k triangles). Hardware-accelerated GPU frame rates were not measured in this environment.*

---

## Technology Stack

| Category | Technologies |
|---|---|
| **Frontend & 3D** | React `19.1.0`, TypeScript `5.8.3`, Vite `6.3.5`, Tailwind CSS `v4.1.4`, Three.js `0.187.0`, `@react-three/fiber` `9.8.2`, `@react-three/drei` `10.7.9`, Zustand `5.1.0`, GSAP `3.15.1`, Lucide React |
| **Backend Engine** | Python 3.12 **Standard Library Only** (`copy`, `heapq`, `itertools`, `random`, `time`, `typing`, `uuid`) |
| **Contract & Testing** | JSON Schema Draft 2020-12, Python `unittest`, Playwright (visual verification) |

---

## Repository Structure

```text
Shaadi_Seating_Solver/
├── contract/                 # Frozen JSON Schema (schema.json) & 4 golden fixtures
├── docs/                     # Architecture, algorithms, benchmarks, AWS & local SAM/LocalStack docs
├── engine/                   # Pure Python stdlib solver, baseline, validator, Hungarian, pipeline
├── infra/                    # AWS infrastructure placeholder (pending deployment)
├── lambda/                   # AWS Lambda handler (handler.py) for SAM & LocalStack
├── tests/                    # 26 unit & benchmark tests + benchmark_results.json
├── tools/                    # gate.py, check_contract.py, invoke_local.py, local_server.py, localstack_setup.py
├── web/                      # React 19 + TypeScript + Three.js interactive 3D simulator
├── docker-compose.localstack.yml  # LocalStack (Finch / Docker) setup for local AWS emulation
└── template.yaml             # AWS SAM template for Lambda + API Gateway + DynamoDB
```

---

## Getting Started

### Prerequisites

- **Python 3.12+** (zero external pip packages required for `engine/` and `tools/gate.py`)
- **Node.js 18+** & **npm**

### Quick Start

```bash
# 1. Clone the repository
git clone https://github.com/Praj-maghiman/Shaadi_Seating_Solver.git
cd Shaadi_Seating_Solver

# 2. Verify backend contract, AST isolation & 26/26 unit tests
python tools/gate.py

# 3. Install frontend dependencies (first time only)
npm --prefix web ci

# 4. Start the local Python solver API (for custom user-entered disruptions)
python tools/local_server.py

# 5. In a second terminal, start the 3D simulator
npm --prefix web run dev
```

*(Alternatively, run the backend via **AWS SAM CLI** or **LocalStack + Finch** — see [`docs/LOCAL_SAM_LOCALSTACK.md`](docs/LOCAL_SAM_LOCALSTACK.md).)*

Open **http://localhost:5173/** in your browser:
1. Select a venue preset (**400-Guest NRI Ballroom**, **240-Guest Destination**, or **Warm-Zone Overload**).
2. In **Occurring Changes**, enter late comers, feuds/exclusions, zone/heater failures, or cancellations (or click **Sample** to load the preset's built-in scenario).
3. Click **Run Quiet Repair** to watch targeted guest relocations in 3D, or **Compare** to launch **Algorithm Battle Mode**.
4. Use the **Floor Plan** tab for the 2D table map & inspector, and the **Insights** tab for KPIs, blocker overrides, audit cards, usher sheet, and validation proof.

<details>
<summary><strong>Supported URL Query Parameters & Live AWS Mode</strong></summary>

- `?fixture=golden` / `?fixture=blocker` — Load frozen contract fixtures directly.
- `?characters=enhanced` / `?characters=standard` — Toggle selective rigged character quality.
- `?perf=1` — Show live WebGL draw-call, triangle, and FPS telemetry overlay.
- `?showcase=1` — Open the character asset preview route.
- **Live AWS Mode:** Set `VITE_API_URL=<your-lambda-function-url>` in `web/.env` before running `npm --prefix web run dev` or `build`.

</details>

---

## Testing & Validation

```powershell
python tools/gate.py
npm --prefix web run lint
npm --prefix web run build
```

- **`python tools/gate.py`:** **PASS** — 4/4 golden fixtures schema-valid (`tools/check_contract.py`), AST isolation verified (`engine/validator.py` has zero imports from `solver`/`baseline`), and **26/26 unit & benchmark tests passing** (including `PYTHONHASHSEED=0..3` determinism and `InvalidPlanError` guard).
- **`npm --prefix web run lint` & `build`:** **PASS** (`tsc --noEmit` 0 errors, Vite production bundle built cleanly).

---

## Design Decisions, Limitations & Future Scope

- **Key Trade-Offs:** Deterministic bounded heuristics (`5–7 ms`) over global MIP/ILP solvers; template-based `AuditCard`s over LLM prose (zero hallucination); hybrid instanced + selective LOD rendering over 400 independent `SkinnedMesh` skeletons.
- **Current Limitations:** Synthetic benchmark presets (no CSV/Excel custom import UI yet); front tables `T01`–`T05` in `nri_ballroom_400` are templated across seeds; `naive_manual_repair` outperforms Quiet Repair on `destination_240` `seed=202`; `Michelle.glb` is the only rigged `SkinnedMesh` human model (Bride, Groom, Photographer, Waiters, and male/stationary guests use procedural articulated geometry); live AWS Lambda/DynamoDB/Step Functions deployment is pending.
- **Future Scope:** Custom CSV/Excel guest import, interactive venue layout editor, live AWS Lambda + DynamoDB + Step Functions deployment, and mobile usher QR check-in.

---

## Acknowledgements

- **Hackathon:** [AWS Bharat Build — Winter Hacks](https://www.wemakedevs.org/aws/winter), organized by **WeMakeDevs** in collaboration with **AWS Builder Center**.
- **3D Assets & Credits:** See [`web/ASSET_CREDITS.md`](web/ASSET_CREDITS.md) for local GLB (`Michelle.glb`, `Xbot.glb` — MIT) and HDRI (`royal_esplanade_1k.hdr` — CC0 1.0) attributions.
