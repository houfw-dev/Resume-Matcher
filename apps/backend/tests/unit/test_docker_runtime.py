"""Regression tests for the Docker backend interpreter contract."""

from __future__ import annotations

import os
import re
import shlex
import subprocess
from pathlib import Path

import pytest

REPO_ROOT = Path(__file__).resolve().parents[4]
DOCKERFILE = REPO_ROOT / "Dockerfile"
START_SCRIPT = REPO_ROOT / "docker" / "start.sh"
COMPOSE_FILE = REPO_ROOT / "docker-compose.yml"


def test_docker_uses_one_explicit_python_for_install_and_runtime() -> None:
    dockerfile = DOCKERFILE.read_text(encoding="utf-8")
    startup = START_SCRIPT.read_text(encoding="utf-8")

    assert "PYTHON_BIN=/usr/local/bin/python" in dockerfile
    assert '"${PYTHON_BIN}" -m pip install .;' in dockerfile
    assert '"${PYTHON_BIN}" -m pip install --ignore-requires-python ".[ocr]"' in dockerfile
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


def test_dockerfile_exposes_optional_ocr_extra() -> None:
    dockerfile = DOCKERFILE.read_text(encoding="utf-8")
    compose = COMPOSE_FILE.read_text(encoding="utf-8")

    assert "ARG INSTALL_OCR=false" in dockerfile
    # rapidocr-onnxruntime==1.4.4 declares Requires-Python <3.13 while the image
    # runs Python 3.13, so pip needs the override or the build fails with
    # "No matching distribution found for rapidocr-onnxruntime==1.4.4".
    assert '"${PYTHON_BIN}" -m pip install --ignore-requires-python ".[ocr]"' in dockerfile
    # rapidocr depends on opencv-python, whose cv2 module needs libGL
    # (libGL.so.1) and libglib (libgthread-2.0.so.0) even for bitmap decoding,
    # so the OCR branch installs both system packages.
    assert "libgl1" in dockerfile
    assert "libglib2.0-0" in dockerfile
    assert "INSTALL_OCR: ${INSTALL_OCR:-true}" in compose


def test_start_script_reports_ocr_availability() -> None:
    output = _run_ocr_report("/usr/bin/true")
    assert "Offline OCR available" in output

    output = _run_ocr_report("/usr/bin/false")
    assert "Offline OCR not installed" in output


def _run_ocr_report(python_bin: str) -> str:
    startup = START_SCRIPT.read_text(encoding="utf-8")
    block = startup.split("# Report whether the optional offline OCR extra is installed", 1)[1].split(
        "# Check for Playwright browsers", 1
    )[0]
    harness = (
        "status() { printf '%s\\n' \"$1\"; }\n"
        "info() { printf '%s\\n' \"$1\"; }\n"
        f'PYTHON_BIN={shlex.quote(python_bin)}\n'
        f"{block}\n"
    )
    result = subprocess.run(
        ["bash", "-c", harness],
        cwd=REPO_ROOT,
        capture_output=True,
        text=True,
        timeout=10,
        check=False,
    )
    assert result.returncode == 0
    return result.stdout + result.stderr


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


def _run_data_writability_guard(data_dir: Path) -> subprocess.CompletedProcess[str]:
    """Run the start script's data-volume writability guard against a temp dir."""
    startup = START_SCRIPT.read_text(encoding="utf-8")
    guard = startup.split("# Verify the data volume is actually writable", 1)[1].split(
        "# Check for Playwright browsers", 1
    )[0]
    harness = (
        "error() { printf '%s\\n' \"$1\"; }\n"
        "status() { printf '%s\\n' \"$1\"; }\n"
        "info() { :; }\n"
        f"DATA_DIR={shlex.quote(str(data_dir))}\n"
        f"{guard}\n"
    )
    return subprocess.run(
        ["bash", "-c", harness],
        cwd=REPO_ROOT,
        capture_output=True,
        text=True,
        timeout=10,
        check=False,
    )


def test_data_guard_accepts_writable_volume(tmp_path: Path) -> None:
    (tmp_path / "resume_matcher.db").write_bytes(b"sqlite")

    result = _run_data_writability_guard(tmp_path)

    assert result.returncode == 0, result.stdout + result.stderr
    assert "Data directory is writable" in result.stdout
    assert list(tmp_path.glob(".write-probe-*")) == []


@pytest.mark.skipif(os.geteuid() == 0, reason="root bypasses directory permission checks")
def test_data_guard_rejects_readonly_volume(tmp_path: Path) -> None:
    # The autouse isolated_backend_state fixture owns tmp_path/"data", so probe
    # a separate directory instead.
    data_dir = tmp_path / "volume"
    data_dir.mkdir()
    data_dir.chmod(0o500)

    try:
        result = _run_data_writability_guard(data_dir)
    finally:
        data_dir.chmod(0o700)

    output = result.stdout + result.stderr
    assert result.returncode == 1
    assert f"Data directory is not writable by" in output
    assert str(data_dir) in output
    assert "chown resume-matcher -R 1000:1000 /app/backend/data" in output


@pytest.mark.skipif(os.geteuid() == 0, reason="root bypasses file permission checks")
def test_data_guard_rejects_readonly_database_file(tmp_path: Path) -> None:
    # Directory is writable (so `touch` succeeds) but the SQLite file is not:
    # this is the root-owned-volume case where reads work and uploads fail.
    database = tmp_path / "resume_matcher.db"
    database.write_bytes(b"sqlite")
    database.chmod(0o444)

    result = _run_data_writability_guard(tmp_path)

    output = result.stdout + result.stderr
    assert result.returncode == 1
    assert "Data file is not writable by" in output
    assert "resume_matcher.db" in output
