import logging
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager
from functools import cache

from redis import Redis
from redis.asyncio import Redis as AsyncRedis
from redis.exceptions import RedisError

from backend.shared.errors import CustomerFeedUnavailable

CHANNEL = "customers:changes"
CHANGE = "customers.changed"


@cache
def publisher() -> Redis:
    return Redis.from_url(
        str(settings().BACKEND_REDIS_URL), socket_connect_timeout=1, socket_timeout=1
    )


@cache
def subscriber() -> AsyncRedis:
    return AsyncRedis.from_url(
        str(settings().BACKEND_REDIS_URL), socket_connect_timeout=1
    )


def publish_change() -> None:
    try:
        publisher().publish(CHANNEL, CHANGE)
    except RedisError:
        logging.getLogger(__name__).warning(
            "No se pudo anunciar un cambio en el directorio."
        )


@asynccontextmanager
async def subscribe_to_changes() -> AsyncIterator[Callable[[], Awaitable[bool]]]:
    try:
        async with subscriber().pubsub() as subscription:
            await subscription.subscribe(CHANNEL)
            confirmation = await subscription.get_message(timeout=2)
            if not confirmation or confirmation["type"] != "subscribe":
                raise CustomerFeedUnavailable

            async def changed() -> bool:
                event = await subscription.get_message(
                    ignore_subscribe_messages=True, timeout=1
                )
                return event is not None and event["type"] == "message"

            yield changed
    except RedisError as exc:
        raise CustomerFeedUnavailable from exc


from backend.shared.settings import settings
