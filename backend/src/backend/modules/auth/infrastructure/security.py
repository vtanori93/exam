import os
from datetime import UTC, datetime, timedelta
from uuid import UUID

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError

from backend.modules.auth.domain.account import TOKEN_SECONDS
from backend.shared.errors import Unauthorized


class Passwords:
    def __init__(self) -> None:
        self.hasher = PasswordHasher()
        self.dummy_hash = self.hasher.hash(os.urandom(32))

    def hash(self, password: str) -> str:
        return self.hasher.hash(password)

    def verify(self, password: str, password_hash: str | None) -> bool:
        try:
            return self.hasher.verify(password_hash or self.dummy_hash, password)
        except InvalidHashError, VerificationError:
            return False


class JwtTokens:
    algorithm = "HS256"
    issuer = "customer-backend"
    audience = "customer-api"

    def __init__(self, secret: str) -> None:
        if len(secret.encode()) < 32:
            raise ValueError("El secreto JWT debe tener al menos 32 bytes.")
        self.secret = secret

    def issue(self, user_id: UUID) -> str:
        now = datetime.now(UTC)
        return jwt.encode(
            {
                "sub": str(user_id),
                "iat": now,
                "exp": now + timedelta(seconds=TOKEN_SECONDS),
                "iss": self.issuer,
                "aud": self.audience,
            },
            self.secret,
            algorithm=self.algorithm,
        )

    def identify(self, token: str) -> UUID:
        try:
            claims: dict[str, object] = jwt.decode(
                token,
                self.secret,
                algorithms=[self.algorithm],
                audience=self.audience,
                issuer=self.issuer,
                options={"require": ["sub", "iat", "exp", "iss", "aud"]},
            )
            issued, expires = claims["iat"], claims["exp"]
            subject = claims["sub"]
            if (
                type(issued) is not int
                or type(expires) is not int
                or not 0 < expires - issued <= TOKEN_SECONDS
                or not isinstance(subject, str)
            ):
                raise Unauthorized
            return UUID(subject)
        except (jwt.InvalidTokenError, ValueError, TypeError) as exc:
            raise Unauthorized from exc
