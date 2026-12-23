"""Run pytest against a disposable, uniquely named Compose project."""

import os
from pathlib import Path
import secrets
import subprocess
import sys
from uuid import uuid4


def main():
    root = Path(__file__).resolve().parent
    env = dict(os.environ)
    env.pop("GRIDIRON_DATABASE_URL", None)
    env.update(
        PYTHON_DOTENV_DISABLED="1",
        RUN_POSTGRES_TESTS="1",
        POSTGRES_HOST="127.0.0.1",
        POSTGRES_PORT=env.get("TEST_POSTGRES_PORT", "55487"),
        POSTGRES_USER="gridiron_test",
        POSTGRES_DB="gridiron_test",
        POSTGRES_PASSWORD=secrets.token_hex(32),
    )
    if env.get("GITHUB_ACTIONS") == "true":
        print("::add-mask::" + env["POSTGRES_PASSWORD"], flush=True)
    # Never attach to the normal development project or remove its volume.
    compose = [
        "docker", "compose", "--env-file", ".env.example", "-f", "compose.yaml",
        "--project-name", "gridiron-test-" + uuid4().hex,
    ]

    def run(command):
        subprocess.run(command, cwd=root, env=env, check=True)

    try:
        run([*compose, "up", "-d", "--wait", "--wait-timeout", "90", "db"])
        run([sys.executable, "-m", "pytest", "-q", "-rs"])
    finally:
        run([*compose, "down", "--volumes"])


if __name__ == "__main__":
    main()
