# AWS Integration & Deployment Status

## 1. Current Cloud Implementation Status

| AWS Service | Intended Role | Current Status | Repository Evidence |
|---|---|---|---|
| **AWS Lambda (Python 3.12)** | Executes `execute_repair_pipeline` and `get_preset` | **Engine Ready / Handler Pending** | `engine/` is 100% Python stdlib; `lambda/__init__.py` is a stub |
| **AWS Amplify** | Hosts the React + Three.js static SPA (`web/dist/`) | **Frontend Ready / Hosting Pending** | `web/src/api.ts` supports `VITE_API_URL` for live API calls |
| **AWS Step Functions** | Orchestrates parallel/staged repair & baseline execution | **Planned** | Not yet defined in `infra/` |
| **Amazon DynamoDB** | Stores versioned event documents (`event_id`, `version`) | **Planned** | Schema fields (`aws_meta.dynamodb_version`) exist in `contract/schema.json` |
| **Amazon CloudWatch** | Execution logging & diagnostics | **Planned** | Not yet provisioned |

---

## 2. Frontend Dual-Mode Integration (`web/src/api.ts`)

- **Local Fixture Mode (Active when `VITE_API_URL` is unset):** Loads pre-computed solver outputs from `web/src/mocks/*.json` and `contract/fixtures/*.json`. Displays **`Demo Data`** in the top navigation bar.
- **Live AWS Mode (Active when `VITE_API_URL` is set):**
  - `GET <VITE_API_URL>?preset=<preset_id>` fetches initial `VenueState` and `DisruptionRequest`.
  - `POST <VITE_API_URL>` sends `{ event_id, base_version, v1_state, disruption_request, overrides }` and expects a schema-valid `RepairResponse`.
  - Displays **`Connecting...`**, **`AWS Connected`** (only after a successful live response), or **`Connection Failed`** (never silently falling back to mock data).

---

## 3. Proposed AWS Architecture (Planned)

```mermaid
flowchart LR
    AMP["AWS Amplify (React + Three.js SPA)"] -->|"HTTPS (VITE_API_URL)"| LURL["Lambda Function URL / API"]
    LURL --> LAM["AWS Lambda (Python 3.12: engine/pipeline.py)"]
    LAM -->|"Get/Put Versioned Event"| DDB["Amazon DynamoDB"]
    LAM -->|"Optional Parallel Orchestration"| SFN["AWS Step Functions"]
    LAM --> CW["Amazon CloudWatch Logs"]
```

---

## 4. Local CLI Simulation of Lambda Invocation

Until `lambda/handler.py` is implemented and deployed, you can invoke the exact AWS-ready pipeline locally using:

```powershell
python tools/invoke_local.py --preset nri_ballroom_400
python tools/invoke_local.py contract/fixtures/change_late_rsvp.json
```
