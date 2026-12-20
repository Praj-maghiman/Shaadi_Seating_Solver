"""Local HTTP API server exposing the Python Quiet-Repair pipeline for the web UI.

Uses Python 3.12 standard library only. Start with:
    python tools/local_server.py
"""

from __future__ import annotations

import argparse
import json
import sys
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, urlparse

REPO_ROOT = Path(__file__).resolve().parent.parent
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from engine.pipeline import InvalidPlanError, execute_repair_pipeline
from engine.presets import PRESET_IDS, get_preset
from tools.check_contract import validate_document


def _json_bytes(payload: Any) -> bytes:
    return json.dumps(payload, ensure_ascii=False).encode("utf-8")


class LocalSolverHandler(BaseHTTPRequestHandler):
    """Handles GET preset loading and POST user-defined disruption repair."""

    server_version = "ShaadiSeatingLocalSolver/1.0"

    def _send_cors_headers(self) -> None:
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Accept")

    def _send_json(self, status: int, payload: Any) -> None:
        body = _json_bytes(payload)
        self.send_response(status)
        self._send_cors_headers()
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, format: str, *args: Any) -> None:
        # Keep console output concise and readable
        sys.stderr.write(f"[local_server] {self.address_string()} - {format % args}\n")

    def do_OPTIONS(self) -> None:
        self.send_response(HTTPStatus.NO_CONTENT)
        self._send_cors_headers()
        self.end_headers()

    def do_GET(self) -> None:
        parsed = urlparse(self.path)
        if parsed.path == "/health":
            self._send_json(HTTPStatus.OK, {"status": "ok", "presets": list(PRESET_IDS)})
            return

        qs = parse_qs(parsed.query)
        preset_id = (qs.get("preset") or ["nri_ballroom_400"])[0]
        if preset_id not in PRESET_IDS:
            self._send_json(
                HTTPStatus.BAD_REQUEST,
                {"error": f"Unknown preset {preset_id!r}. Expected one of {list(PRESET_IDS)}."},
            )
            return

        try:
            seed = int((qs.get("seed") or ["42"])[0])
        except ValueError:
            self._send_json(HTTPStatus.BAD_REQUEST, {"error": "Invalid integer seed."})
            return

        empty_flag = (qs.get("empty") or ["0"])[0] in ("1", "true", "yes")
        v1_state, disruption_request = get_preset(preset_id, seed=seed)
        if empty_flag:
            disruption_request = {
                **disruption_request,
                "scenario_label": "Custom User Disruptions",
                "disruptions": [],
            }

        self._send_json(
            HTTPStatus.OK,
            {
                "preset": preset_id,
                "v1_state": v1_state,
                "disruption_request": disruption_request,
            },
        )

    def do_POST(self) -> None:
        try:
            content_length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            self._send_json(HTTPStatus.BAD_REQUEST, {"error": "Invalid Content-Length header."})
            return

        raw_body = self.rfile.read(content_length)
        try:
            body = json.loads(raw_body.decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError) as exc:
            self._send_json(HTTPStatus.BAD_REQUEST, {"error": f"Invalid JSON body: {exc}"})
            return

        if not isinstance(body, dict):
            self._send_json(HTTPStatus.BAD_REQUEST, {"error": "Request body must be a JSON object."})
            return

        v1_state = body.get("v1_state")
        disruption_request = body.get("disruption_request")
        overrides = body.get("overrides")

        if not isinstance(v1_state, dict) or not isinstance(disruption_request, dict):
            self._send_json(
                HTTPStatus.BAD_REQUEST,
                {"error": "Both 'v1_state' and 'disruption_request' objects are required."},
            )
            return

        disruptions = disruption_request.get("disruptions")
        if not isinstance(disruptions, list) or len(disruptions) == 0:
            self._send_json(
                HTTPStatus.BAD_REQUEST,
                {
                    "error": (
                        "Please enter at least one occurring change "
                        "(late RSVP, feud/exclusion, heater/zone change, or cancellation) "
                        "before running Quiet Repair."
                    )
                },
            )
            return

        v1_errors = validate_document(v1_state, def_name="VenueState")
        if v1_errors:
            self._send_json(
                HTTPStatus.BAD_REQUEST,
                {"error": f"Invalid VenueState: {'; '.join(v1_errors[:3])}"},
            )
            return

        req_errors = validate_document(disruption_request, def_name="DisruptionRequest")
        if req_errors:
            self._send_json(
                HTTPStatus.BAD_REQUEST,
                {"error": f"Invalid DisruptionRequest: {'; '.join(req_errors[:3])}"},
            )
            return

        try:
            response = execute_repair_pipeline(
                v1_state,
                disruption_request,
                overrides=overrides if isinstance(overrides, dict) else None,
            )
        except (ValueError, InvalidPlanError) as exc:
            self._send_json(HTTPStatus.BAD_REQUEST, {"error": str(exc)})
            return

        self._send_json(HTTPStatus.OK, response)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Run local Quiet-Repair HTTP server.")
    parser.add_argument("--host", default="127.0.0.1", help="Bind host (default: 127.0.0.1).")
    parser.add_argument("--port", type=int, default=8000, help="Bind port (default: 8000).")
    args = parser.parse_args(argv)

    server = ThreadingHTTPServer((args.host, args.port), LocalSolverHandler)
    print(f"Shaadi Seating Solver local API listening on http://{args.host}:{args.port}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down local solver server.")
    finally:
        server.server_close()
    return 0


if __name__ == "__main__":
    sys.exit(main())
