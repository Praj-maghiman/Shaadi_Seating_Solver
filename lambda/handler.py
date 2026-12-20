"""AWS Lambda & SAM / LocalStack handler for Shaadi Seating Solver (Python 3.12 stdlib)."""

from __future__ import annotations

import base64
import json
import os
import sys
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parent.parent
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from engine.pipeline import InvalidPlanError, execute_repair_pipeline
from engine.presets import PRESET_IDS, get_preset

try:
    from tools.check_contract import validate_document
except ImportError:  # pragma: no cover - optional when tools/ is omitted from Lambda zip
    validate_document = None  # type: ignore[assignment]


CORS_HEADERS = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Accept",
    "Content-Type": "application/json; charset=utf-8",
}


def _response(status_code: int, payload: Any) -> dict[str, Any]:
    return {
        "statusCode": status_code,
        "headers": CORS_HEADERS,
        "body": json.dumps(payload, ensure_ascii=False),
    }


def _extract_method(event: dict[str, Any]) -> str:
    if "httpMethod" in event and event["httpMethod"]:
        return str(event["httpMethod"]).upper()
    req_ctx = event.get("requestContext")
    if isinstance(req_ctx, dict):
        http_info = req_ctx.get("http")
        if isinstance(http_info, dict) and http_info.get("method"):
            return str(http_info["method"]).upper()
    return "POST" if event.get("body") else "GET"


def _extract_body(event: dict[str, Any]) -> dict[str, Any] | None:
    raw = event.get("body")
    if raw is None:
        return None
    if isinstance(raw, dict):
        return raw
    if event.get("isBase64Encoded"):
        raw = base64.b64decode(raw).decode("utf-8")
    parsed = json.loads(str(raw))
    if not isinstance(parsed, dict):
        raise ValueError("Request body must be a JSON object.")
    return parsed


def _maybe_persist_dynamodb(v1_state: dict[str, Any], response: dict[str, Any]) -> None:
    """Optionally persist the solved version to DynamoDB when DYNAMODB_TABLE is configured."""
    table_name = os.environ.get("DYNAMODB_TABLE", "").strip()
    if not table_name:
        return
    try:
        import boto3  # type: ignore[import-not-found]
    except ImportError:
        return

    endpoint_url = os.environ.get("AWS_ENDPOINT_URL") or None
    ddb = boto3.resource("dynamodb", endpoint_url=endpoint_url)
    table = ddb.Table(table_name)
    table.put_item(
        Item={
            "event_id": str(response.get("event_id", v1_state.get("event_id", "EVT_UNKNOWN"))),
            "version": int(response.get("version", 2)),
            "status": str(response.get("status", "UNKNOWN")),
            "payload_json": json.dumps(response, ensure_ascii=False),
        }
    )


def lambda_handler(event: dict[str, Any], context: Any = None) -> dict[str, Any]:
    """Handle API Gateway / Lambda Function URL / SAM / LocalStack requests."""
    event = event or {}
    method = _extract_method(event)

    if method == "OPTIONS":
        return {"statusCode": 204, "headers": CORS_HEADERS, "body": ""}

    if method == "GET":
        qs = event.get("queryStringParameters") or {}
        if qs.get("health") == "1":
            return _response(200, {"status": "ok", "presets": list(PRESET_IDS)})

        preset_id = str(qs.get("preset") or "nri_ballroom_400")
        if preset_id not in PRESET_IDS:
            return _response(
                400,
                {"error": f"Unknown preset {preset_id!r}. Expected one of {list(PRESET_IDS)}."},
            )

        try:
            seed = int(qs.get("seed") or 42)
        except ValueError:
            return _response(400, {"error": "Invalid integer seed."})

        empty_flag = str(qs.get("empty") or "0").lower() in ("1", "true", "yes")
        v1_state, disruption_request = get_preset(preset_id, seed=seed)
        if empty_flag:
            disruption_request = {
                **disruption_request,
                "scenario_label": "Custom User Disruptions",
                "disruptions": [],
            }

        return _response(
            200,
            {
                "preset": preset_id,
                "v1_state": v1_state,
                "disruption_request": disruption_request,
            },
        )

    if method != "POST":
        return _response(405, {"error": f"Unsupported HTTP method: {method}"})

    try:
        body = _extract_body(event)
    except (ValueError, json.JSONDecodeError) as exc:
        return _response(400, {"error": f"Invalid JSON body: {exc}"})

    if not body:
        return _response(400, {"error": "Missing JSON request body."})

    v1_state = body.get("v1_state")
    disruption_request = body.get("disruption_request")
    overrides = body.get("overrides")

    if not isinstance(v1_state, dict) or not isinstance(disruption_request, dict):
        return _response(
            400,
            {"error": "Both 'v1_state' and 'disruption_request' objects are required."},
        )

    disruptions = disruption_request.get("disruptions")
    if not isinstance(disruptions, list) or len(disruptions) == 0:
        return _response(
            400,
            {
                "error": (
                    "Please enter at least one occurring change "
                    "(late RSVP, feud/exclusion, heater/zone change, or cancellation) "
                    "before running Quiet Repair."
                )
            },
        )

    if validate_document is not None:
        v1_errors = validate_document(v1_state, def_name="VenueState")
        if v1_errors:
            return _response(400, {"error": f"Invalid VenueState: {'; '.join(v1_errors[:3])}"})

        req_errors = validate_document(disruption_request, def_name="DisruptionRequest")
        if req_errors:
            return _response(
                400, {"error": f"Invalid DisruptionRequest: {'; '.join(req_errors[:3])}"}
            )

    req_id = getattr(context, "aws_request_id", None) if context is not None else None
    try:
        response = execute_repair_pipeline(
            v1_state,
            disruption_request,
            overrides=overrides if isinstance(overrides, dict) else None,
            aws_meta={
                "execution_mode": "AWS_LAMBDA",
                **({"request_id": str(req_id)} if req_id else {}),
            },
        )
        _maybe_persist_dynamodb(v1_state, response)
    except (ValueError, InvalidPlanError) as exc:
        return _response(400, {"error": str(exc)})

    return _response(200, response)
