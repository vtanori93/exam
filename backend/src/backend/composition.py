from collections.abc import Iterator
from functools import cache
from typing import Annotated

from fastapi import Depends
from fastapi.security import OAuth2PasswordBearer
from redis import Redis
from redis.backoff import NoBackoff
from redis.retry import Retry
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from backend.modules.auth.application.queries import identify
from backend.modules.auth.domain.account import Account
from backend.modules.auth.infrastructure.login_throttle import RedisLoginThrottle
from backend.modules.auth.infrastructure.repository import AccountRepository
from backend.modules.auth.infrastructure.security import JwtTokens, Passwords
from backend.modules.customers.infrastructure import events
from backend.modules.customers.infrastructure.repository import CustomerRepository
from backend.shared.database import engine
from backend.shared.errors import CustomerFeedUnavailable
from backend.shared.settings import settings

CUSTOMER_INVALIDATION = events.CHANGE
announce_customer_change = events.publish_change
customer_changes = events.subscribe_to_changes

bearer = OAuth2PasswordBearer(
    tokenUrl="/auth/token",
    auto_error=False,
    description="Token de acceso con vigencia de 15 minutos.",
)


def session() -> Iterator[Session]:
    with Session(engine()) as connection:
        yield connection


Database = Annotated[Session, Depends(session)]


def accounts(database: Database) -> AccountRepository:
    return AccountRepository(database)


def customers(database: Database) -> CustomerRepository:
    return CustomerRepository(database)


@cache
def passwords() -> Passwords:
    return Passwords()


@cache
def tokens() -> JwtTokens:
    return JwtTokens(settings().BACKEND_JWT_SECRET.get_secret_value())


@cache
def login_throttle() -> RedisLoginThrottle:
    client = Redis.from_url(
        str(settings().BACKEND_REDIS_URL),
        socket_connect_timeout=1,
        socket_timeout=1,
        retry=Retry(NoBackoff(), 0),
    )
    return RedisLoginThrottle(client)


Accounts = Annotated[AccountRepository, Depends(accounts)]
Customers = Annotated[CustomerRepository, Depends(customers)]


def current_account(
    accounts: Accounts, token: Annotated[str | None, Depends(bearer)]
) -> Account:
    return identify(accounts, tokens(), token or "")


def check_account_token(token: str) -> None:
    try:
        with Session(engine()) as database:
            identify(AccountRepository(database), tokens(), token)
    except SQLAlchemyError as exc:
        raise CustomerFeedUnavailable from exc
