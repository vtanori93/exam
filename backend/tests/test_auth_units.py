from hashlib import sha256
from unittest.mock import create_autospec

import pytest
from redis import Redis
from redis.exceptions import ConnectionError

from backend.modules.auth.domain.account import (
    validate_bootstrap_password,
    validate_bootstrap_username,
)
from backend.modules.auth.infrastructure.login_throttle import (
    ACCOUNT_LIMIT,
    GLOBAL_LIMIT,
    WINDOW_SECONDS,
    LoginThrottled,
    RedisLoginThrottle,
    ThrottleUnavailable,
)
from backend.modules.auth.infrastructure.security import JwtTokens, Passwords


@pytest.mark.parametrize(
    ("supplied", "expected"),
    [("  SAMPLE_01  ", "sample_01"), ("Team+Tag@Example.mx", "team+tag@example.mx")],
)
def test_bootstrap_normalizes_names(supplied: str, expected: str) -> None:
    assert validate_bootstrap_username(supplied) == expected


@pytest.mark.parametrize("username", ["ab", "a" * 65, "_bad", "sample@example", "a b"])
def test_bootstrap_rejects_invalid_names(username: str) -> None:
    with pytest.raises(ValueError, match="Usa de 3 a 64"):
        validate_bootstrap_username(username)


@pytest.mark.parametrize("password", ["x" * 11, "x" * 129, " " * 12])
def test_bootstrap_rejects_invalid_passwords(password: str) -> None:
    with pytest.raises(ValueError, match="entre 12 y 128"):
        validate_bootstrap_password(password)


@pytest.mark.parametrize("length", [12, 128])
def test_bootstrap_accepts_password_length_boundaries(length: int) -> None:
    validate_bootstrap_password("x" * length)


def test_security_rejects_short_secret_and_corrupt_hash() -> None:
    with pytest.raises(ValueError, match="32 bytes"):
        JwtTokens("á" * 15)
    assert not Passwords().verify("synthetic-password", "malformed-hash")


def test_login_quota_uses_separate_limits_and_hashes_the_username() -> None:
    redis = create_autospec(Redis, instance=True)
    redis.increx.return_value = [1, 1]
    throttle = RedisLoginThrottle(redis)

    throttle.acquire("user@example.mx")
    throttle.check_health()

    first, second = redis.increx.call_args_list
    assert first.args == ("login:global",)
    assert first.kwargs == {"ubound": GLOBAL_LIMIT, "ex": WINDOW_SECONDS, "enx": True}
    assert second.args == (f"login:user:{sha256(b'user@example.mx').hexdigest()}",)
    assert second.kwargs == {"ubound": ACCOUNT_LIMIT, "ex": WINDOW_SECONDS, "enx": True}
    redis.ping.assert_called_once_with()


@pytest.mark.parametrize("reply", [None, [1], [1, 3]])
def test_login_quota_rejects_invalid_redis_replies(reply: object) -> None:
    redis = create_autospec(Redis, instance=True)
    redis.increx.return_value = reply
    with pytest.raises(ThrottleUnavailable):
        RedisLoginThrottle(redis).acquire("synthetic")
    redis.increx.assert_called_once()


def test_login_quota_reports_rate_limit_and_connection_failure() -> None:
    redis = create_autospec(Redis, instance=True)
    throttle = RedisLoginThrottle(redis)
    redis.increx.return_value = [GLOBAL_LIMIT, 0]
    with pytest.raises(LoginThrottled):
        throttle.acquire("synthetic")
    redis.increx.side_effect = ConnectionError("test")
    redis.ping.side_effect = ConnectionError("test")
    with pytest.raises(ThrottleUnavailable):
        throttle.acquire("synthetic")
    with pytest.raises(ThrottleUnavailable):
        throttle.check_health()


def test_jwt_rejects_a_token_lifetime_outside_the_contract() -> None:
    from datetime import UTC, datetime
    from uuid import uuid4

    import jwt

    from backend.modules.auth.domain.account import TOKEN_SECONDS
    from backend.shared.errors import Unauthorized

    secret = "synthetic-signing-key-for-tests-only"
    tokens = JwtTokens(secret)
    now = int(datetime.now(UTC).timestamp())
    token = jwt.encode(
        {
            "sub": str(uuid4()),
            "iat": now,
            "exp": now + TOKEN_SECONDS + 1,
            "iss": tokens.issuer,
            "aud": tokens.audience,
        },
        secret,
        algorithm=tokens.algorithm,
    )
    with pytest.raises(Unauthorized):
        tokens.identify(token)
