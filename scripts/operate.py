"""Arranque y restablecimiento del entorno local."""

from __future__ import annotations

import fcntl
import os
import subprocess
import sys

from environment import ROOT, compose_command, compose_environment, provision

OBSERVABILITY_SERVICES = ("collector", "loki", "tempo", "prometheus", "grafana")


def compose(*args: str, payload: str | None = None, capture: bool = False) -> str:
    environment = compose_environment()
    if (
        environment.get("OBSERVABILITY_MODE") != "on"
        and environment.get("INFRA_OTEL_ENDPOINT", "http://collector:4318").rstrip("/")
        == "http://collector:4318"
    ):
        environment["INFRA_OTEL_ENDPOINT"] = ""
    result = subprocess.run(
        [*compose_command(), *args],
        check=True,
        text=True,
        input=payload,
        env=environment,
        stdout=subprocess.PIPE if capture else None,
    )
    return result.stdout if capture else ""


def main() -> None:
    operation = sys.argv[1]
    os.environ["OBSERVABILITY_MODE"] = (
        "on" if operation == "up-observability" else "off"
    )
    subprocess.run(
        ["docker", "info", "--format", "{{.ServerVersion}}"],
        check=True,
        stdout=subprocess.DEVNULL,
    )
    subprocess.run(["docker", "compose", "version"], check=True)
    if os.environ.get("PORTAL_ISOLATED") == "1":
        operate(operation)
        return
    with (ROOT / "backend" / ".portal-config.lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        provision()
        operate(operation)


def operate(operation: str) -> None:
    if operation == "reset":
        compose(
            "--profile", "*", "down", "--volumes", "--remove-orphans", "--rmi", "local"
        )
    compose("build", "migrate")
    compose("up", "-d", "--wait", "db")
    compose("run", "--rm", "--no-deps", "-T", "migrate")
    compose("up", "-d", "--build", "--wait", "backend", "frontend")
    compose("--profile", "maintenance", "rm", "-f", "migrate")
    observability_enabled = compose_environment().get("OBSERVABILITY_MODE") == "on"
    if not observability_enabled:
        compose("--profile", "observability", "rm", "-s", "-f", *OBSERVABILITY_SERVICES)
    origin = compose(
        "exec",
        "-T",
        "frontend",
        "node",
        "tools/runtime-status.ts",
        "origin",
        capture=True,
    ).strip()
    port = compose("port", "backend", "8000", capture=True).strip().rsplit(":", 1)[-1]
    print(f"Dashboard y documentación: {origin} y {origin}/docs")
    print(f"Documentación de FastAPI: http://localhost:{port}/docs", flush=True)
    if observability_enabled:
        try:
            compose("up", "-d", *OBSERVABILITY_SERVICES)
            compose(
                "exec",
                "-T",
                "frontend",
                "node",
                "tools/runtime-status.ts",
                "observability",
            )
        except subprocess.CalledProcessError as exc:
            raise ValueError(
                "Portal disponible. Observabilidad degradada. Consulta make logs."
            ) from exc
        grafana_port = (
            compose("port", "grafana", "3000", capture=True).strip().rsplit(":", 1)[-1]
        )
        print(f"Grafana: http://localhost:{grafana_port}/d/customer-portal")


if __name__ == "__main__":
    try:
        main()
    except (KeyboardInterrupt, EOFError):
        sys.exit("Operación cancelada.")
    except (
        ValueError,
        OSError,
        subprocess.CalledProcessError,
    ) as exc:
        sys.exit(f"No se pudo completar la operación. {exc}")
