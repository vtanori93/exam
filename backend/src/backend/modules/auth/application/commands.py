from backend.modules.auth.domain.account import (
    AccountReader,
    LoginThrottle,
    PasswordVerifier,
    Tokens,
    normalize_username,
)
from backend.shared.errors import Unauthorized


def authenticate(
    accounts: AccountReader,
    passwords: PasswordVerifier,
    tokens: Tokens,
    throttle: LoginThrottle,
    username: str,
    password: str,
) -> str:
    username = normalize_username(username)
    throttle.acquire(username)
    account = accounts.by_username(username)
    verified = passwords.verify(password, account.password_hash if account else None)
    if not verified or account is None or not account.active:
        raise Unauthorized
    return tokens.issue(account.id)
