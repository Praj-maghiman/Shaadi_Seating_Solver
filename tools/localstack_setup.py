"""Package and deploy Shaadi Seating Solver to LocalStack (http://localhost:4566).

Requires:
  - LocalStack running via Finch or Docker (`docker-compose.localstack.yml`)
  - AWS CLI (`aws`) installed locally
"""

from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
import zipfile
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
BUILD_DIR = REPO_ROOT / ".localstack_build"
ZIP_PATH = BUILD_DIR / "shaadi_lambda.zip"

INCLUDE_DIRS = ("engine", "lambda", "contract", "tools")


def build_lambda_zip() -> Path:
    BUILD_DIR.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(ZIP_PATH, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        for folder in INCLUDE_DIRS:
            base = REPO_ROOT / folder
            if not base.exists():
                continue
            for file_path in base.rglob("*"):
                if file_path.is_dir() or "__pycache__" in file_path.parts:
                    continue
                if file_path.suffix == ".pyc":
                    continue
                zf.write(file_path, file_path.relative_to(REPO_ROOT))
    return ZIP_PATH


def run_aws(endpoint: str, args: list[str], check: bool = True) -> subprocess.CompletedProcess[str]:
    env = {
        **os.environ,
        "AWS_ACCESS_KEY_ID": os.environ.get("AWS_ACCESS_KEY_ID", "test"),
        "AWS_SECRET_ACCESS_KEY": os.environ.get("AWS_SECRET_ACCESS_KEY", "test"),
        "AWS_DEFAULT_REGION": os.environ.get("AWS_DEFAULT_REGION", "us-east-1"),
    }
    cmd = ["aws", "--endpoint-url", endpoint, *args]
    return subprocess.run(cmd, env=env, text=True, capture_output=True, check=check)


def main() -> int:
    parser = argparse.ArgumentParser(description="Deploy Lambda + DynamoDB to LocalStack.")
    parser.add_argument("--endpoint", default="http://localhost:4566", help="LocalStack endpoint URL.")
    parser.add_argument("--function-name", default="shaadi-seating-solver", help="Lambda function name.")
    parser.add_argument("--table-name", default="shaadi-seating-events", help="DynamoDB table name.")
    args = parser.parse_args()

    zip_path = build_lambda_zip()
    print(f"Packaged Lambda bundle: {zip_path} ({zip_path.stat().st_size} bytes)")

    # 1. Create DynamoDB table (ignore if already exists)
    ddb_res = run_aws(
        args.endpoint,
        [
            "dynamodb",
            "create-table",
            "--table-name",
            args.table_name,
            "--attribute-definitions",
            "AttributeName=event_id,AttributeType=S",
            "AttributeName=version,AttributeType=N",
            "--key-schema",
            "AttributeName=event_id,KeyType=HASH",
            "AttributeName=version,KeyType=RANGE",
            "--billing-mode",
            "PAY_PER_REQUEST",
        ],
        check=False,
    )
    if ddb_res.returncode == 0:
        print(f"Created DynamoDB table: {args.table_name}")
    elif "ResourceInUseException" in ddb_res.stderr:
        print(f"DynamoDB table already exists: {args.table_name}")
    else:
        print(ddb_res.stderr, file=sys.stderr)
        return 1

    # 2. Create or update Lambda function
    exists = run_aws(args.endpoint, ["lambda", "get-function", "--function-name", args.function_name], check=False)
    if exists.returncode == 0:
        run_aws(
            args.endpoint,
            [
                "lambda",
                "update-function-code",
                "--function-name",
                args.function_name,
                "--zip-file",
                f"fileb://{zip_path}",
            ],
        )
        print(f"Updated Lambda function: {args.function_name}")
    else:
        run_aws(
            args.endpoint,
            [
                "lambda",
                "create-function",
                "--function-name",
                args.function_name,
                "--runtime",
                "python3.12",
                "--handler",
                "lambda.handler.lambda_handler",
                "--role",
                "arn:aws:iam::000000000000:role/lambda-role",
                "--timeout",
                "30",
                "--memory-size",
                "512",
                "--environment",
                f"Variables={{DYNAMODB_TABLE={args.table_name},AWS_ENDPOINT_URL={args.endpoint}}}",
                "--zip-file",
                f"fileb://{zip_path}",
            ],
        )
        print(f"Created Lambda function: {args.function_name}")

    # 3. Create or fetch Lambda Function URL
    url_res = run_aws(
        args.endpoint,
        ["lambda", "get-function-url-config", "--function-name", args.function_name],
        check=False,
    )
    if url_res.returncode != 0:
        url_res = run_aws(
            args.endpoint,
            [
                "lambda",
                "create-function-url-config",
                "--function-name",
                args.function_name,
                "--auth-type",
                "NONE",
            ],
        )
    url_data = json.loads(url_res.stdout)
    fn_url = url_data.get("FunctionUrl", "").rstrip("/")
    print(f"\nLocalStack Function URL: {fn_url}")
    print(f"Set in web/.env: VITE_API_URL={fn_url}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
