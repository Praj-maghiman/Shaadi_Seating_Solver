# Running Locally with Finch, LocalStack & AWS SAM CLI

No AWS account is required to run the Lambda + DynamoDB backend locally.

## Prerequisites
- **Finch** (`finch`) or Docker (`docker`)
- **AWS SAM CLI** (`sam`) — for `sam local start-api`
- **AWS CLI** (`aws`) — already installed if `aws --version` works

---

## Option 1: AWS SAM CLI (with Finch or Docker)

1. Ensure Finch VM is running (on Windows/macOS):
   ```powershell
   finch vm init
   finch vm start
   ```
2. Build and start the local API Gateway + Python 3.12 Lambda:
   ```powershell
   sam build
   sam local start-api --port 8000
   ```
3. Start the frontend in another terminal (Vite already proxies `/api` to `127.0.0.1:8000`):
   ```powershell
   npm --prefix web run dev
   ```

---

## Option 2: LocalStack (with Finch or Docker)

1. Start LocalStack on port `4566`:
   ```powershell
   finch compose -f docker-compose.localstack.yml up -d
   # (or: docker compose -f docker-compose.localstack.yml up -d)
   ```
2. Package and deploy the Lambda + DynamoDB table into LocalStack:
   ```powershell
   python tools/localstack_setup.py
   ```
3. Copy the printed `VITE_API_URL` into `web/.env` and start the frontend:
   ```powershell
   npm --prefix web run dev
   ```
