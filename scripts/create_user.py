#!/usr/bin/env python3
"""Crea la cuenta de soporte por defecto con el backend activo."""

from __future__ import annotations

import argparse
import getpass
import json
import os
import stat
import subprocess
import sys
import warnings
from pathlib import Path

from operate import compose

SUPPORT_EMAIL = "support@support.mx"
SUPPORT_PASSWORD_FILE = Path(__file__).resolve().parents[1] / ".support-password"


def read_password(path: Path | None) -> str:
    if path is not None:
        try:
            descriptor = os.open(path, os.O_RDONLY | os.O_NONBLOCK)
        except FileNotFoundError:
            raise ValueError(f"Falta el archivo de contraseña {path}.") from None
        with os.fdopen(descriptor, encoding="utf-8") as source:
            mode = os.fstat(source.fileno()).st_mode
            if not stat.S_ISREG(mode):
                raise ValueError("Usa un archivo de contraseña regular.")
            if path != SUPPORT_PASSWORD_FILE and stat.S_IMODE(mode) not in {
                0o600,
                0o400,
            }:
                raise ValueError("Usa un archivo de contraseña con permisos 600 o 400.")
            try:
                return source.read().removesuffix("\n")
            except UnicodeDecodeError:
                raise ValueError(
                    "El archivo de contraseña debe estar en UTF-8."
                ) from None

    with warnings.catch_warnings():
        warnings.simplefilter("error", getpass.GetPassWarning)
        password = getpass.getpass(
            "Contraseña (8 a 128 caracteres, mayúscula, minúscula, número y símbolo): "
        )
        if password != getpass.getpass("Confirma la contraseña: "):
            raise ValueError("Las contraseñas no coinciden.")
    return password


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--email",
        "--username",
        dest="email",
        help="Correo electrónico de la cuenta o identificador existente al restablecer.",
    )
    parser.add_argument(
        "--password-file", type=Path, help="Archivo privado de contraseña."
    )
    parser.add_argument(
        "--reset", action="store_true", help="Actualiza una cuenta existente."
    )
    args = parser.parse_args()
    username = args.email
    password_file = args.password_file
    if not args.reset and username is None and password_file is None:
        username = SUPPORT_EMAIL
        password_file = SUPPORT_PASSWORD_FILE
    if (not username or password_file is None) and not sys.stdin.isatty():
        raise ValueError("Sin terminal, indica --email y --password-file.")
    if not username:
        username = input(
            "Correo electrónico o usuario existente: "
            if args.reset
            else "Correo electrónico: "
        )
    payload = json.dumps(
        {"username": username, "password": read_password(password_file)}
    )
    compose(
        "exec",
        "-T",
        "backend",
        "python",
        "-m",
        "backend.bootstrap",
        "reset" if args.reset else "create",
        payload=payload,
    )


if __name__ == "__main__":
    try:
        main()
    except (KeyboardInterrupt, EOFError):
        sys.exit("Operación cancelada.")
    except (ValueError, OSError, getpass.GetPassWarning) as exc:
        sys.exit(f"No se pudo completar la operación. {exc}")
    except subprocess.CalledProcessError as exc:
        sys.exit(exc.returncode)
