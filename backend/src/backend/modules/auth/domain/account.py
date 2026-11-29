from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Protocol
from uuid import UUID

TOKEN_SECONDS = 900
BOOTSTRAP_USERNAME_GUIDANCE = (
    "Usa de 3 a 64 caracteres con un correo válido o un nombre que empiece "
    "con una letra ASCII o un número y solo incluya letras ASCII, números, "
    "punto, guion o guion bajo."
)
BOOTSTRAP_PASSWORD_GUIDANCE = (
    "La contraseña debe tener entre 12 y 128 caracteres "
    "y al menos un carácter que no sea espacio."
)


@dataclass(frozen=True)
class Account:
    id: UUID
    username: str
    password_hash: str
    active: bool


class AccountReader(Protocol):
    def by_username(self, username: str) -> Account | None: ...
    def by_id(self, user_id: UUID) -> Account | None: ...


class PasswordVerifier(Protocol):
    def verify(self, password: str, password_hash: str | None) -> bool: ...


class LoginThrottle(Protocol):
    def acquire(self, username: str) -> None: ...


class Tokens(Protocol):
    def issue(self, user_id: UUID) -> str: ...
    def identify(self, token: str) -> UUID: ...


def normalize_username(username: str) -> str:
    return username.strip().casefold()


def validate_bootstrap_username(username: str) -> str:
    normalized = normalize_username(username)
    name = r"[a-z0-9][a-z0-9_.-]*"
    email = (
        r"[a-z0-9][a-z0-9_+%-]*(?:\.[a-z0-9_+%-]+)*"
        r"@(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]*[a-z0-9])?"
    )
    if not 3 <= len(normalized) <= 64 or not re.fullmatch(
        f"(?:{name}|{email})", normalized
    ):
        raise ValueError(BOOTSTRAP_USERNAME_GUIDANCE)
    return normalized


def validate_bootstrap_password(password: str) -> None:
    if not 12 <= len(password) <= 128 or password.isspace():
        raise ValueError(BOOTSTRAP_PASSWORD_GUIDANCE)
