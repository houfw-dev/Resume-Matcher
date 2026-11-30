"""Regression tests for the Docker backend interpreter contract."""

from __future__ import annotations

import os
import re
import subprocess
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[4]
DOCKERFILE = REPO_ROOT / "Dockerfile"
START_SCRIPT = REPO_ROOT / "docker" / "start.sh"


def test_docker_uses_one_explicit_python_for_install_and_runtime() -> None:
    dockerfile = DOCKERFILE.read_text(encoding="utf-8")
    startup = START_SCRIPT.read_text(encoding="utf-8")

    assert "PYTHON_BIN=/usr/local/bin/python" in dockerfile
    assert 'RUN "${PYTHON_BIN}" -m pip install .' in dockerfile
    assert 'RUN "${PYTHON_BIN}" -m playwright install chromium' in dockerfile
    assert '"$PYTHON_BIN" -m playwright install chromium' in startup
    assert '"$PYTHON_BIN" -m uvicorn app.main:app' in startup
    assert re.search(r"^\s*python(?:3)?\s+-m\s+(?:uvicorn|playwright)\b", startup, re.MULTILINE) is None


def test_start_script_rejects_missing_interpreter_before_runtime_setup() -> None:
    missing = "/definitely/missing/resume-matcher-python"
    output = _run_interpreter_guard({"PYTHON_BIN": missing})

    assert f"Python interpreter not found: {missing}" in output
    assert "Created data directory" not in output


def test_start_script_rejects_interpreter_without_backend_deps() -> None:
    # /usr/bin/false is executable but never satisfies `import uvicorn`.
    output = _run_interpreter_guard({"PYTHON_BIN": "/usr/bin/false"})

    assert "Backend dependencies are missing from /usr/bin/false" in output
    assert "Created data directory" not in output


def test_start_script_refuses_host_checkout_before_launching() -> None:
    startup = START_SCRIPT.read_text(encoding="utf-8")

    assert "[ ! -d /app/backend ] || [ ! -f /app/frontend/server.js ]" in startup
    layout_guard = startup.index("docker/start.sh is the container entrypoint")
    interpreter_guard = startup.index('PYTHON_BIN="${PYTHON_BIN:-/usr/local/bin/python}"')
    assert layout_guard < interpreter_guard


def _run_interpreter_guard(env_overrides: dict[str, str]) -> str:
    """Execute the start script's interpreter guard in isolation.

    The container's Bash 5 runs the whole script; macOS's default Bash 3.2
    cannot parse unrelated log-level normalization, which is outside this
    test's scope.
    """
    env = os.environ.copy()
    env.update(env_overrides)

    startup = START_SCRIPT.read_text(encoding="utf-8")
    guard = startup.split("# Resolve and validate the backend interpreter", 1)[1].split(
        "# Check and create data directory", 1
    )[0]
    harness = "error() { printf '%s\\n' \"$1\"; }\ninfo() { :; }\n" f"{guard}\n"

    result = subprocess.run(
        ["bash", "-c", harness],
        cwd=REPO_ROOT,
        env=env,
        capture_output=True,
        text=True,
        timeout=10,
        check=False,
    )

    assert result.returncode == 1
    return result.stdout + result.stderr
