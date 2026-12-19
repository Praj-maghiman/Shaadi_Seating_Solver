"""Single AWS-ready pipeline entrypoint combining Quiet Repair, Full Re-Solve Baseline, and Validator."""

from __future__ import annotations

import time
import uuid
from typing import Any

from engine.baseline import solve_quality_baseline
from engine.solver import repair_plan
from engine.validator import validate_plan


class InvalidPlanError(RuntimeError):
    """Raised when Quiet Repair reports SOLVED but fails independent H1-H6 validation."""

    def __init__(
        self,
        message: str,
        validation_report: dict[str, Any],
        response_preview: dict[str, Any] | None = None,
    ) -> None:
        super().__init__(message)
        self.validation_report = validation_report
        self.response_preview = response_preview


def _build_aws_meta(
    v1_state: dict[str, Any],
    duration_ms: int,
    aws_meta: dict[str, Any] | None,
) -> dict[str, Any]:
    default_version = int(v1_state.get("version", 1))
    meta = {
        "request_id": f"req-local-{uuid.uuid4().hex[:12]}",
        "duration_ms": max(0, int(duration_ms)),
        "dynamodb_version": max(0, default_version),
        "execution_mode": "LOCAL_SOLVER",
    }
    if isinstance(aws_meta, dict):
        if aws_meta.get("request_id"):
            meta["request_id"] = str(aws_meta["request_id"])
        if aws_meta.get("duration_ms") is not None:
            meta["duration_ms"] = max(0, int(aws_meta["duration_ms"]))
        if aws_meta.get("dynamodb_version") is not None:
            meta["dynamodb_version"] = max(0, int(aws_meta["dynamodb_version"]))
        if aws_meta.get("execution_mode") in ("LOCAL_STUB", "LOCAL_SOLVER", "AWS_LAMBDA"):
            meta["execution_mode"] = str(aws_meta["execution_mode"])
    return meta


def execute_repair_pipeline(
    v1_state: dict[str, Any],
    disruption_request: dict[str, Any] | list[dict[str, Any]] | None,
    overrides: dict[str, bool] | None = None,
    aws_meta: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Execute Quiet Repair + Quality Baseline + Independent Validation and return a RepairResponse dict."""
    t0 = time.perf_counter()

    qr_res = repair_plan(v1_state, disruption_request, overrides=overrides)
    base_res = solve_quality_baseline(v1_state, disruption_request, seed=42, overrides=overrides)

    qr_validation = validate_plan(
        v1_state,
        disruption_request,
        qr_res["state"],
        is_baseline=False,
        overrides=overrides,
        audit_trail=qr_res["audit_trail"],
        status=qr_res["status"],
    )
    base_validation = validate_plan(
        v1_state,
        disruption_request,
        base_res["state"],
        is_baseline=True,
        overrides=overrides,
        status=base_res["status"],
    )

    total_ms = max(1, int(round((time.perf_counter() - t0) * 1000)))
    eff_aws_meta = _build_aws_meta(v1_state, total_ms, aws_meta)
    next_version = int(v1_state.get("version", 1)) + 1

    response = {
        "event_id": str(v1_state.get("event_id", "EVT_UNKNOWN")),
        "version": next_version,
        "status": qr_res["status"],
        "quiet_repair": {
            "state": qr_res["state"],
            "validation": qr_validation,
            "audit_trail": qr_res["audit_trail"],
            "usher_change_sheet": qr_res["usher_change_sheet"],
            "blocker_diagnostics": qr_res["blocker_diagnostics"],
        },
        "full_resolve_baseline": {
            "state": base_res["state"],
            "validation": base_validation,
        },
        "aws_meta": eff_aws_meta,
    }

    if qr_res["status"] == "SOLVED" and not qr_validation["is_valid"]:
        raise InvalidPlanError(
            f"Quiet Repair reported SOLVED but failed independent validation: {qr_validation['summary']}",
            validation_report=qr_validation,
            response_preview=response,
        )

    return response
