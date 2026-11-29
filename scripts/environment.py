"""Inventario y aprovisionamiento local de la configuración de Compose."""

from __future__ import annotations

import os
import re
import secrets
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PROJECT_DEFAULTS = {
    "backend": {
        "BACKEND_PORT": "8000",
        "BACKEND_DB_HOST": "db",
        "BACKEND_DB_PORT": "5432",
        "BACKEND_DB_NAME": "customers",
        "BACKEND_DB_USER": "customers",
        "BACKEND_DB_PASSWORD": "",
        "BACKEND_DB_OPTIONS": "",
        "BACKEND_JWT_SECRET": "",
        "BACKEND_REDIS_URL": "redis://redis:6379/0",
        "BACKEND_TEST_REDIS_URL": "redis://redis:6379/1",
        "BACKEND_DB_TIMEOUT_SECONDS": "4",
        "BACKEND_DB_POOL_SIZE": "5",
        "BACKEND_DB_POOL_OVERFLOW": "10",
        "BACKEND_DB_MAX_CONNECTIONS": "100",
        "BACKEND_WORKERS": "1",
        "BACKEND_HTTP_CONCURRENCY": "32",
        "BACKEND_LOGIN_CONCURRENCY": "2",
        "INFRA_BACKEND_CPUS": "0",
        "INFRA_BACKEND_MEMORY": "0",
        "INFRA_GRAFANA_PASSWORD": "",
        "INFRA_GRAFANA_PORT": "3001",
        "INFRA_OTEL_ENDPOINT": "http://collector:4318",
        "INFRA_ENVIRONMENT": "local",
    },
    "frontend": {
        "FRONTEND_PORT": "3000",
        "FRONTEND_ORIGIN": "http://localhost:3000",
        "FRONTEND_API_URL": "http://backend:8000",
        "FRONTEND_API_TIMEOUT_MS": "5000",
        "FRONTEND_HOST": "0.0.0.0",
        "FRONTEND_INTERNAL_PORT": "3000",
        "FRONTEND_COOKIE_SECURE": "auto",
    },
}
PROJECTS = tuple(PROJECT_DEFAULTS)
LEGACY = {
    "POSTGRES_PASSWORD": "BACKEND_DB_PASSWORD",
    "JWT_SECRET": "BACKEND_JWT_SECRET",
    "GRAFANA_PASSWORD": "INFRA_GRAFANA_PASSWORD",
    "GRAFANA_PORT": "INFRA_GRAFANA_PORT",
    "ORIGIN": "FRONTEND_ORIGIN",
    "BACKEND_URL": "FRONTEND_API_URL",
    "OTEL_ENDPOINT": "INFRA_OTEL_ENDPOINT",
}
SECRETS = {"BACKEND_DB_PASSWORD", "BACKEND_JWT_SECRET", "INFRA_GRAFANA_PASSWORD"}


def dotenv(path: Path) -> dict[str, str]:
    return parse_dotenv(path.read_text(encoding="utf-8"), path.name)


def parse_dotenv(content: str, filename: str) -> dict[str, str]:
    values: dict[str, str] = {}
    for line_number, line in enumerate(content.splitlines(), 1):
        item = line.strip()
        if not item or item.startswith("#"):
            continue
        key, separator, value = item.partition("=")
        key = key.strip()
        if not separator or not re.fullmatch(r"[A-Z][A-Z0-9_]*", key):
            raise ValueError(f"{filename}:{line_number}: asignación inválida.")
        if key in values:
            raise ValueError(f"{filename}:{line_number}: clave duplicada {key}.")
        value = value.lstrip()
        if value.startswith(("'", '"')):
            quoted = re.fullmatch(r"""(['"])((?:\\.|.)*?)\1(?:\s*#.*)?""", value)
            if quoted is None:
                raise ValueError(
                    f"{filename}:{line_number}: comillas inválidas para {key}."
                )
            value = quoted[2].replace("\\" + quoted[1], quoted[1]).replace("\\\\", "\\")
        else:
            value = re.split(r"\s+#", value, maxsplit=1)[0].rstrip()
        values[key] = value
    return values


def serialize(values: dict[str, str]) -> str:
    def quote(value: str) -> str:
        if "\n" in value or "\r" in value:
            raise ValueError("La configuración local usa valores de una línea.")
        return "'" + value.replace("\\", "\\\\").replace("'", "\\'") + "'"

    return "".join(f"{name}={quote(value)}\n" for name, value in values.items())


def atomic_write(path: Path, content: str) -> None:
    with tempfile.NamedTemporaryFile(
        mode="w", dir=path.parent, prefix=".portal-config-", delete=False
    ) as output:
        temporary = Path(output.name)
        output.write(content)
        output.flush()
        os.fsync(output.fileno())
    try:
        temporary.replace(path)
    finally:
        temporary.unlink(missing_ok=True)


def provision(root: Path = ROOT) -> None:
    if os.environ.get("PORTAL_ISOLATED") == "1":
        return
    legacy = root / ".env"
    old: dict[str, str] = {}
    if legacy.exists():
        for key, value in dotenv(legacy).items():
            target = LEGACY.get(key, key)
            if target in old and old[target] != value:
                raise ValueError(
                    f"Configuración anterior con claves incompatibles para {target}."
                )
            old[target] = value
    remaining = set(old)
    pending: dict[Path, str] = {}
    for project in PROJECTS:
        path = root / project / ".env"
        defaults = PROJECT_DEFAULTS[project]
        current = dotenv(path) if path.exists() else {}
        invalid = set(current) - defaults.keys()
        if invalid:
            raise ValueError(
                f"{project}: claves sin propietario: {', '.join(sorted(invalid))}."
            )
        values: dict[str, str] = {}
        for key, default in defaults.items():
            remaining.discard(key)
            if key in current and key in old and current[key] != old[key]:
                raise ValueError(f"{project}: conflicto de configuración para {key}.")
            value = current.get(key, old.get(key, default))
            if key in SECRETS and not value:
                if key in current or key in old:
                    raise ValueError(f"{project}: {key} está vacía.")
                value = os.environ.get(key) or secrets.token_hex(32)
            values[key] = value
        pending[path] = serialize(values)
    if remaining:
        raise ValueError(
            f"Configuración anterior con claves sin propietario: {', '.join(sorted(remaining))}."
        )
    for path, content in pending.items():
        if not path.exists() or path.read_text() != content:
            atomic_write(path, content)
        path.chmod(0o600)
        if dotenv(path) != parse_dotenv(content, path.name):
            raise ValueError(
                f"No se pudo verificar la configuración de {path.parent.name}."
            )
    legacy.unlink(missing_ok=True)


def compose_command() -> list[str]:
    isolated = os.environ.get("PORTAL_ISOLATED") == "1"
    command = [
        "docker",
        "compose",
        "--project-directory",
        str(ROOT),
        "-f",
        str(ROOT / "compose.yaml"),
    ]
    for project in PROJECTS:
        path = ROOT / project / ".env"
        command.extend(
            (
                "--env-file",
                str(path if path.exists() and not isolated else Path(os.devnull)),
            )
        )
    return command


def compose_environment() -> dict[str, str]:
    local: dict[str, str] = {}
    if os.environ.get("PORTAL_ISOLATED") != "1":
        for project in PROJECTS:
            path = ROOT / project / ".env"
            if path.exists():
                local.update(dotenv(path))
    return {**local, **os.environ}
