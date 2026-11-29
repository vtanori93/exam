"""Verifica la propiedad y proyección de la configuración local."""

from __future__ import annotations

import json
import os
import re
import subprocess
import tokenize
import unittest
from io import StringIO
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from environment import (
    PROJECT_DEFAULTS,
    PROJECTS,
    ROOT,
    SECRETS,
    compose_command,
    compose_environment,
    dotenv,
    provision,
    serialize,
)

SKIP = {
    "node_modules",
    ".git",
    ".venv",
    ".svelte-kit",
    "build",
    "test-results",
    "playwright-report",
}
ALLOWED = {Path(project) / ".env" for project in PROJECTS}


DATABASE = {
    "BACKEND_DB_HOST",
    "BACKEND_DB_PORT",
    "BACKEND_DB_NAME",
    "BACKEND_DB_USER",
    "BACKEND_DB_PASSWORD",
    "BACKEND_DB_OPTIONS",
    "BACKEND_DB_TIMEOUT_SECONDS",
    "BACKEND_DB_POOL_SIZE",
    "BACKEND_DB_POOL_OVERFLOW",
}
TELEMETRY = {"INFRA_OTEL_ENDPOINT", "INFRA_ENVIRONMENT"}
FRONTEND = {
    "FRONTEND_ORIGIN",
    "FRONTEND_API_URL",
    "FRONTEND_API_TIMEOUT_MS",
    "FRONTEND_HOST",
    "FRONTEND_INTERNAL_PORT",
    "FRONTEND_COOKIE_SECURE",
}
EXPECTED = {
    "db": {"POSTGRES_USER", "POSTGRES_DB", "POSTGRES_PASSWORD"},
    "migrate": DATABASE,
    "backend": DATABASE
    | TELEMETRY
    | {
        "BACKEND_JWT_SECRET",
        "BACKEND_REDIS_URL",
        "BACKEND_WORKERS",
        "BACKEND_HTTP_CONCURRENCY",
        "BACKEND_LOGIN_CONCURRENCY",
        "BACKEND_DB_MAX_CONNECTIONS",
    },
    "backend-quality": DATABASE | {"BACKEND_JWT_SECRET", "BACKEND_REDIS_URL"},
    "frontend": FRONTEND | TELEMETRY,
    "frontend-quality": {
        "FRONTEND_ORIGIN",
        "FRONTEND_API_URL",
        "FRONTEND_INTERNAL_PORT",
        "GF_SECURITY_ADMIN_PASSWORD",
    },
    "browser": {"E2E_BASE_URL", "E2E_BACKEND_URL", "E2E_USERNAME"},
    "grafana": {
        "GF_SECURITY_ADMIN_USER",
        "GF_SECURITY_ADMIN_PASSWORD",
        "GF_USERS_ALLOW_SIGN_UP",
        "GF_AUTH_ANONYMOUS_ENABLED",
        "GF_USERS_DEFAULT_LANGUAGE",
        "GF_ANALYTICS_REPORTING_ENABLED",
    },
}


def mapping(value: object) -> dict[str, object]:
    if not isinstance(value, dict) or not all(isinstance(key, str) for key in value):
        raise TypeError("Se esperaba un objeto de configuración.")
    return dict(value)


def check_projection() -> None:
    synthetic = "literal $d # @ ' espacio"
    source = {
        **compose_environment(),
        **dict.fromkeys(SECRETS, synthetic),
    }
    base = subprocess.run(
        [*compose_command(), "config", "--services"],
        cwd=ROOT.parent,
        env={**source, "COMPOSE_PROFILES": ""},
        capture_output=True,
        text=True,
        check=True,
    )
    if set(base.stdout.splitlines()) != {
        "db",
        "redis",
        "backend",
        "frontend",
    }:
        raise ValueError("El arranque base debe incluir solo los servicios del portal.")
    result = subprocess.run(
        [*compose_command(), "--profile", "*", "config", "--format", "json"],
        cwd=ROOT.parent,
        env=source,
        text=True,
        stdout=subprocess.PIPE,
        check=True,
    )
    specification: object = json.loads(result.stdout)
    services = mapping(mapping(specification).get("services"))
    for name, service in services.items():
        definition = mapping(service)
        if definition.get("env_file"):
            raise ValueError(f"El servicio {name} recibe un archivo dotenv completo.")
        environment = mapping(definition.get("environment", {}))
        if environment.keys() != EXPECTED.get(name, set()):
            raise ValueError(f"Proyección no autorizada en {name}.")
        if name == "db" and environment["POSTGRES_PASSWORD"] != synthetic.replace(
            "$", "$$"
        ):
            raise ValueError("Compose alteró la contraseña sintética.")


def check_source() -> None:
    for folder in (
        ROOT / "backend" / "src",
        ROOT / "backend" / "migrations",
        ROOT / "backend" / "tests",
        ROOT / "scripts",
    ):
        for path in folder.rglob("*.py"):
            source = path.read_text()
            if any(
                token.type == tokenize.COMMENT
                and token.string.startswith("# type: ignore")
                for token in tokenize.generate_tokens(StringIO(source).readline)
            ):
                raise ValueError(f"Supresión de tipos en {path.relative_to(ROOT)}.")
            if re.search(
                r"\btyping(?:_extensions)?\.(?:Any|cast)\b|^from typing(?:_extensions)? import [^\n]*(?:\bAny\b|\bcast\b)",
                source,
                re.MULTILINE,
            ):
                raise ValueError(
                    f"Conversión sin validación en {path.relative_to(ROOT)}."
                )
            if (
                folder.name == "src"
                and path != ROOT / "backend/src/backend/shared/settings.py"
                and re.search(
                    r"\bos\.(?:environ|getenv)\b|^from os import [^\n]*\b(?:environ|getenv)\b",
                    source,
                    re.MULTILINE,
                )
            ):
                raise ValueError(
                    f"Lectura de entorno fuera del módulo de configuración en {path.relative_to(ROOT)}."
                )
    root = ROOT / "frontend" / "src"
    for path in root.rglob("*"):
        if path.suffix not in {".ts", ".svelte", ".js"}:
            continue
        source = path.read_text()
        if re.search(
            r"@ts-(?:ignore|nocheck|expect-error)|process\s*\.\s*env|import\.meta\.env|\$app/env/public|\$env/",
            source,
        ):
            raise ValueError(
                f"Lectura de entorno o supresión de tipos en {path.relative_to(ROOT)}."
            )
        if (
            "$app/env/private" in source
            and path != root / "lib/server/configuration.ts"
        ):
            raise ValueError(
                f"Lectura de entorno fuera del módulo privado en {path.relative_to(ROOT)}."
            )


def check_schemas(declared_keys: set[str]) -> None:
    frontend = (ROOT / "frontend/src/env.ts").read_text()
    backend = (ROOT / "backend/src/backend/shared/settings.py").read_text()
    expected_frontend = FRONTEND | TELEMETRY
    expected_backend = EXPECTED["backend"]
    for name, declared, expected in (
        ("frontend", frontend, expected_frontend),
        ("backend", backend, expected_backend),
    ):
        keys = set(
            re.findall(r"(?m)^\s*((?:BACKEND|FRONTEND|INFRA)_[A-Z0-9_]+):", declared)
        )
        if keys != expected or not keys.issubset(declared_keys):
            difference = (keys ^ expected) | (keys - declared_keys)
            raise ValueError(
                f"Esquema de {name} divergente: {', '.join(sorted(difference))}."
            )
    if re.search(r"\b(?:public|access):", frontend):
        raise ValueError(
            "Se agregó una declaración pública fuera de la lista autorizada."
        )


def check() -> None:
    key_owners: dict[str, str] = {}
    for folder, children, files in os.walk(ROOT):
        children[:] = [child for child in children if child not in SKIP]
        for name in files:
            relative = (Path(folder) / name).relative_to(ROOT)
            if (name == ".env" or name.startswith(".env.")) and relative not in ALLOWED:
                raise ValueError(f"Archivo dotenv adicional: {relative}.")
    compose = (ROOT / "compose.yaml").read_text()
    compose_keys = set(
        re.findall(r"\$\{((?:BACKEND|FRONTEND|INFRA)_[A-Z0-9_]+)", compose)
    )
    for project, defaults in PROJECT_DEFAULTS.items():
        for key, value in defaults.items():
            if key in key_owners or not key.startswith(
                ("BACKEND_", "INFRA_") if project == "backend" else ("FRONTEND_",)
            ):
                raise ValueError(f"Propietario inválido para {key}.")
            if key in SECRETS and value:
                raise ValueError(
                    f"Los valores predeterminados incluyen un secreto en {key}."
                )
            key_owners[key] = project
        active = ROOT / project / ".env"
        if os.environ.get("PORTAL_ISOLATED") != "1":
            values = dotenv(active)
            unexpected = set(values) - defaults.keys()
            if unexpected:
                raise ValueError(
                    f"Claves no declaradas: {', '.join(sorted(unexpected))}."
                )
    for key in sorted(SECRETS):
        if not compose_environment().get(key):
            raise ValueError(f"Falta {key}.")
    if compose_keys != set(key_owners):
        raise ValueError(
            f"Claves divergentes en Compose: {', '.join(sorted(compose_keys ^ set(key_owners)))}."
        )
    check_schemas(set(key_owners))
    check_projection()
    check_source()


class EnvironmentTests(unittest.TestCase):
    def test_provision_from_empty_projects(self) -> None:
        with TemporaryDirectory() as directory:
            root = Path(directory)
            for project in PROJECTS:
                (root / project).mkdir()
            with patch.dict(os.environ, {}, clear=True):
                provision(root)
            for project, defaults in PROJECT_DEFAULTS.items():
                path = root / project / ".env"
                self.assertEqual(list(path.parent.iterdir()), [path])
                self.assertEqual(path.stat().st_mode & 0o777, 0o600)
                values = dotenv(path)
                self.assertEqual(values.keys(), defaults.keys())
                for key, default in defaults.items():
                    if key in SECRETS:
                        self.assertRegex(values[key], r"^[a-f0-9]{64}$")
                    else:
                        self.assertEqual(values[key], default)

    def test_literal(self) -> None:
        with TemporaryDirectory() as directory:
            path = Path(directory) / ".env"
            values = {"BACKEND_DB_PASSWORD": """parte $V # espacio " ' @ : / ?"""}
            path.write_text(serialize(values))
            self.assertEqual(dotenv(path), values)
            path.write_text("FRONTEND_PORT=1\nFRONTEND_PORT=2\n")
            with self.assertRaisesRegex(ValueError, "clave duplicada FRONTEND_PORT"):
                dotenv(path)

    def test_migration(self) -> None:
        with TemporaryDirectory() as directory:
            root = Path(directory)
            for project in PROJECTS:
                (root / project).mkdir()
            legacy = root / ".env"
            legacy.write_text("ORIGIN=http://localhost:9000\n")
            with patch.dict(os.environ, {"PORTAL_ISOLATED": "0"}):
                provision(root)
                original = {
                    project: (root / project / ".env").read_bytes()
                    for project in PROJECTS
                }
                provision(root)
                self.assertEqual(
                    original,
                    {
                        project: (root / project / ".env").read_bytes()
                        for project in PROJECTS
                    },
                )
                self.assertFalse(legacy.exists())
                self.assertEqual(
                    dotenv(root / "frontend" / ".env")["FRONTEND_ORIGIN"],
                    "http://localhost:9000",
                )


if __name__ == "__main__":
    check()
    unittest.main()
