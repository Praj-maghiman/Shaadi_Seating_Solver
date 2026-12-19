"""Repo verification gate for Shaadi Seating Solver (pure Python stdlib)."""

from __future__ import annotations

import ast
import subprocess
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
VALIDATOR_PATH = REPO_ROOT / "engine" / "validator.py"
FORBIDDEN_IMPORT_TOKENS = ("solver", "baseline")


def check_contract() -> bool:
    print("=== [1/3] Contract Schema Check ===", flush=True)
    proc = subprocess.run(
        [sys.executable, str(REPO_ROOT / "tools" / "check_contract.py")],
        cwd=str(REPO_ROOT),
        check=False,
    )
    return proc.returncode == 0


def check_validator_isolation() -> bool:
    print("=== [2/3] Validator Isolation AST Check ===", flush=True)
    if not VALIDATOR_PATH.exists():
        print("[PASS] engine/validator.py not present yet (Slice 0) — isolation check skipped cleanly.", flush=True)
        return True

    source = VALIDATOR_PATH.read_text(encoding="utf-8")
    try:
        tree = ast.parse(source, filename=str(VALIDATOR_PATH))
    except SyntaxError as exc:
        print(f"[FAIL] engine/validator.py syntax error: {exc}", flush=True)
        return False

    violations: list[str] = []
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for alias in node.names:
                if any(tok in alias.name.lower() for tok in FORBIDDEN_IMPORT_TOKENS):
                    violations.append(f"line {node.lineno}: import {alias.name}")
        elif isinstance(node, ast.ImportFrom):
            mod = node.module or ""
            names = ", ".join(alias.name for alias in node.names)
            if any(tok in mod.lower() for tok in FORBIDDEN_IMPORT_TOKENS) or any(
                tok in alias.name.lower() for alias in node.names for tok in FORBIDDEN_IMPORT_TOKENS
            ):
                violations.append(f"line {node.lineno}: from {mod} import {names}")

    if violations:
        print("[FAIL] Forbidden imports detected in engine/validator.py:", flush=True)
        for v in violations:
            print(f"       - {v}", flush=True)
        return False

    print("[PASS] engine/validator.py has zero imports referencing solver or baseline.", flush=True)
    return True


def run_unit_tests() -> bool:
    print("=== [3/3] Unit Tests (unittest discover) ===", flush=True)
    proc = subprocess.run(
        [sys.executable, "-m", "unittest", "discover", "-s", "tests", "-v"],
        cwd=str(REPO_ROOT),
        check=False,
    )
    has_test_files = any((REPO_ROOT / "tests").glob("test_*.py"))
    if proc.returncode == 5 and not has_test_files:
        print("[PASS] No test_*.py files yet (Slice 0); unittest exit code 5 allowed until Slice 1.", flush=True)
        return True
    return proc.returncode == 0


def main() -> int:
    contract_ok = check_contract()
    isolation_ok = check_validator_isolation()
    tests_ok = run_unit_tests()

    print("\n=== GATE SUMMARY ===")
    print(f"Contract Check:      {'PASS' if contract_ok else 'FAIL'}")
    print(f"Validator Isolation: {'PASS' if isolation_ok else 'FAIL'}")
    print(f"Unit Tests:          {'PASS' if tests_ok else 'FAIL'}")

    overall = contract_ok and isolation_ok and tests_ok
    print(f"OVERALL GATE:        {'PASS' if overall else 'FAIL'}")
    return 0 if overall else 1


if __name__ == "__main__":
    sys.exit(main())
