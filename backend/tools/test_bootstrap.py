"""Prueba de aceptación del arranque en un proyecto Compose aislado."""

from __future__ import annotations

import base64
import hmac
import json
import os
import secrets
import subprocess
import sys
import time
from pathlib import Path
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import Request, urlopen


def run(
    *command: str,
    capture_output: bool = False,
    env: dict[str, str] | None = None,
    stdin: int | None = None,
) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        command,
        text=True,
        check=True,
        capture_output=capture_output,
        env=env,
        stdin=stdin,
    )


def verify_running_services() -> None:
    services = run(
        "python3",
        "scripts/compose.py",
        "--profile",
        "*",
        "ps",
        "--all",
        "--format",
        "{{.Service}}",
        capture_output=True,
    ).stdout.splitlines()
    assert sorted(services) == ["backend", "db", "frontend", "redis"], services


def account_snapshot() -> str:
    query = """SELECT id || ':' || username || ':' || md5(password_hash)
               FROM auth.accounts WHERE active IS TRUE
               AND password_hash LIKE '$argon2id$%' ORDER BY username;"""
    return run(
        "python3",
        "scripts/compose.py",
        "exec",
        "-T",
        "db",
        "psql",
        "-U",
        "customers",
        "-d",
        "customers",
        "-At",
        "-c",
        query,
        capture_output=True,
    ).stdout.strip()


def account_command(password_file: Path) -> list[str]:
    return [
        "python3",
        "scripts/create_user.py",
        "--username",
        os.environ["BOOTSTRAP_USERNAME"].upper(),
        "--password-file",
        str(password_file),
    ]


def make_expired_token() -> None:
    user_id = account_snapshot().split(":", 1)[0]
    key = os.environ["BACKEND_JWT_SECRET"]
    now = int(time.time())
    claims = {
        "sub": user_id,
        "iat": now - 120,
        "exp": now - 60,
        "iss": "customer-backend",
        "aud": "customer-api",
    }

    def encode(data: bytes) -> bytes:
        return base64.urlsafe_b64encode(data).rstrip(b"=")

    parts = [
        encode(json.dumps(item).encode())
        for item in [{"alg": "HS256", "typ": "JWT"}, claims]
    ]
    payload = b".".join(parts)
    signature = encode(hmac.digest(key.encode(), payload, "sha256"))
    Path(os.environ["E2E_EXPIRED_TOKEN_FILE"]).write_bytes(payload + b"." + signature)


def verify_initial() -> None:
    run("make", "up", stdin=subprocess.DEVNULL)
    verify_running_services()
    assert not account_snapshot(), "El arranque creó una cuenta."

    password_file = Path(os.environ["BOOTSTRAP_PASSWORD_FILE"])
    invalid_file = password_file.with_name("invalid-password")
    invalid_file.write_text("breve-test")
    result = subprocess.run(
        account_command(invalid_file), text=True, capture_output=True, check=False
    )
    assert result.returncode and "12 y 128" in result.stderr
    assert "breve-test" not in result.stdout + result.stderr
    run(*account_command(password_file), stdin=subprocess.DEVNULL)
    snapshot = account_snapshot()
    assert snapshot.split(":")[1] == os.environ["BOOTSTRAP_USERNAME"]
    duplicate = subprocess.run(
        account_command(password_file), text=True, capture_output=True, check=False
    )
    assert duplicate.returncode and "No se pudo crear" in duplicate.stderr
    assert account_snapshot() == snapshot
    make_expired_token()
    print("Arranque sin credenciales y alta independiente con Argon2id verificados.")


def verify_restart() -> None:
    before = account_snapshot()
    original = os.environ["BACKEND_JWT_SECRET"]
    run("make", "down")
    run("make", "up", stdin=subprocess.DEVNULL)
    verify_running_services()
    assert before and account_snapshot() == before
    assert os.environ["BACKEND_JWT_SECRET"] == original
    print("Reinicio verificado: se conservaron cuenta, hash y configuración.")


def primary_snapshot() -> str:
    username = os.environ["BOOTSTRAP_USERNAME"]
    return next(
        row for row in account_snapshot().splitlines() if row.split(":")[1] == username
    )


def verify_reset() -> None:
    original = Path(os.environ["BOOTSTRAP_PASSWORD_FILE"])
    replacement = original.with_name("replacement-password")
    replacement.write_text("synthetic-" + secrets.token_hex(24))
    before = primary_snapshot()
    run(*account_command(replacement), "--reset", stdin=subprocess.DEVNULL)

    def authenticator(password_file: Path) -> int:
        published = run(
            "python3",
            "scripts/compose.py",
            "port",
            "backend",
            "8000",
            capture_output=True,
        )
        port = published.stdout.strip().rsplit(":", 1)[1]
        data = urlencode(
            {
                "username": os.environ["BOOTSTRAP_USERNAME"],
                "password": password_file.read_text().rstrip("\n"),
            }
        ).encode()
        request = Request(f"http://127.0.0.1:{port}/auth/token", data=data)
        try:
            with urlopen(request, timeout=10) as response:
                status: object = response.status
                if not isinstance(status, int):
                    raise TypeError("Estado HTTP inválido.")
                return status
        except HTTPError as error:
            return error.code

    after = primary_snapshot()
    assert before.rsplit(":", 1)[0] == after.rsplit(":", 1)[0] and before != after
    assert authenticator(original) == 400 and authenticator(replacement) == 200
    print(
        "Cambio de contraseña verificado: se conserva el ID y solo funciona la contraseña nueva."
    )


if __name__ == "__main__":
    {"start": verify_initial, "restart": verify_restart, "reset": verify_reset}[
        sys.argv[1]
    ]()
