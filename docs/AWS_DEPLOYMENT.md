# AWS Integration & Deployment Status

## 1. Current Cloud Implementation Status

| AWS Service | Intended Role | Current Status | Repository Evidence |
|---|---|---|---|
| **AWS Lambda (Python 3.12)** | Executes `execute_repair_pipeline` and `get_preset` | **Handler Implemented (Local SAM & LocalStack Ready)** | `engine/` is 100% Python stdlib; `lambda/handler.py` + `template.yaml` implemented |
| **AWS Amplify** | Hosts the React + Three.js static SPA (`web/dist/`) | **Frontend Ready / Hosting Pending** | `web/src/api.ts` supports `VITE_API_URL` and `/api` local proxy |
| **AWS Step Functions** | Orchestrates parallel/staged repair & baseline execution | **Planned (LocalStack Service Enabled)** | Included in `docker-compose.localstack.yml` |
| **Amazon DynamoDB** | Stores versioned event documents (`event_id`, `version`) | **LocalStack / SAM Ready** | `ShaadiEventsTable` in `template.yaml`; `DYNAMODB_TABLE` persistence in `lambda/handler.py` |
| **Amazon CloudWatch** | Execution logging & diagnostics | **Planned** | Not yet provisioned |

---

## 2. Frontend Dual-Mode Integration (`web/src/api.ts`)

- **Local Solver / Fixture Mode (Active when `VITE_API_URL` is unset):** Proxies `/api` to the local Python solver (`python tools/local_server.py` or `sam local start-api --port 8000`) for user-entered disruptions, and falls back to `web/src/mocks/*.json` / `contract/fixtures/*.json` for unmodified preset samples. Displays **`Demo Data`** in the top navigation bar.
- **Live AWS / LocalStack Mode (Active when `VITE_API_URL` is set):**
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

## 4. Local Simulation (CLI, Python Server, SAM CLI & LocalStack)

You can run the exact AWS-ready pipeline and Lambda handler locally without an AWS account:

```powershell
# CLI invocation
python tools/invoke_local.py --preset nri_ballroom_400
python tools/invoke_local.py contract/fixtures/change_late_rsvp.json

# Local HTTP server for the web UI (/api proxy)
python tools/local_server.py
```

For **AWS SAM CLI** (`template.yaml`) and **LocalStack + Finch** (`docker-compose.localstack.yml`, `tools/localstack_setup.py`), see [`LOCAL_SAM_LOCALSTACK.md`](LOCAL_SAM_LOCALSTACK.md).
