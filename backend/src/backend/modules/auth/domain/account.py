from __future__ import annotations

from dataclasses import dataclass
from typing import Protocol
from uuid import UUID

TOKEN_SECONDS = 900
BOOTSTRAP_PASSWORD_GUIDANCE = (
    "La contraseña debe tener entre 8 y 128 caracteres e incluir "
    "una mayúscula, una minúscula, un número y un carácter especial."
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


def validate_bootstrap_password(password: str) -> None:
    if not (
        8 <= len(password) <= 128
        and any(character.isupper() for character in password)
        and any(character.islower() for character in password)
        and any(character.isdecimal() for character in password)
        and any(
            character.isprintable()
            and not character.isalnum()
            and not character.isspace()
            for character in password
        )
    ):
        raise ValueError(BOOTSTRAP_PASSWORD_GUIDANCE)
