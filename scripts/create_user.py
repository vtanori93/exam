"""Crea una cuenta con PostgreSQL y el backend activos."""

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


def read_password(path: Path | None) -> str:
    if path is not None:
        with os.fdopen(os.open(path, os.O_RDONLY | os.O_NONBLOCK)) as source:
            mode = os.fstat(source.fileno()).st_mode
            if not stat.S_ISREG(mode) or stat.S_IMODE(mode) not in {0o600, 0o400}:
                raise ValueError("Usa un archivo de contraseña con permisos 600 o 400.")
            return source.read().removesuffix("\n")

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
    if not sys.stdin.isatty() and (not username or args.password_file is None):
        raise ValueError("Sin terminal, indica --email y --password-file.")
    if not username:
        username = input(
            "Correo electrónico o usuario existente: "
            if args.reset
            else "Correo electrónico: "
        )
    payload = json.dumps(
        {"username": username, "password": read_password(args.password_file)}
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
