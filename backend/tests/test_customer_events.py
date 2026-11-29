import asyncio
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager
from unittest.mock import AsyncMock, Mock, create_autospec

import pytest
from fastapi import WebSocket, WebSocketDisconnect
from redis.asyncio import Redis as AsyncRedis
from redis.exceptions import RedisError

from backend.modules.customers.infrastructure import events
from backend.modules.customers.presentation import socket
from backend.shared.errors import CustomerFeedUnavailable, Unauthorized
from backend.shared.settings import settings


@pytest.mark.parametrize(
    ("authorization", "failure", "code"),
    [
        ("Basic synthetic", None, 1008),
        ("Bearer ", None, 1008),
        ("Bearer synthetic", Unauthorized(), 1008),
        ("Bearer synthetic", CustomerFeedUnavailable(), 1011),
        ("Bearer synthetic", WebSocketDisconnect(), None),
    ],
)
def test_websocket_rejects_invalid_or_unavailable_sessions(
    monkeypatch: pytest.MonkeyPatch,
    authorization: str,
    failure: Exception | None,
    code: int | None,
) -> None:
    connection = create_autospec(WebSocket, instance=True)
    connection.headers = {"authorization": authorization}
    check = Mock(side_effect=failure)
    monkeypatch.setattr(socket, "check_account_token", check)

    asyncio.run(socket.customer_events(connection))

    connection.accept.assert_not_awaited()
    if code is None:
        connection.close.assert_not_awaited()
    else:
        connection.close.assert_awaited_once_with(code=code)
    if failure is not None:
        check.assert_called_once_with("synthetic")
    else:
        check.assert_not_called()


@pytest.mark.parametrize("receive_type", ["websocket.disconnect", "websocket.receive"])
def test_websocket_rechecks_the_session_before_sending_invalidation(
    monkeypatch: pytest.MonkeyPatch, receive_type: str
) -> None:
    connection = create_autospec(WebSocket, instance=True)
    connection.headers = {"authorization": "Bearer synthetic"}
    check = Mock()
    monkeypatch.setattr(socket, "check_account_token", check)

    async def exercise() -> None:
        disconnect = asyncio.Event()

        async def receive() -> dict[str, str]:
            await disconnect.wait()
            return {"type": receive_type}

        changed = AsyncMock(side_effect=[True, False])

        async def send(_message: str) -> None:
            if connection.send_text.await_count == 2:
                disconnect.set()
                await asyncio.sleep(0)

        @asynccontextmanager
        async def changes() -> AsyncIterator[Callable[[], Awaitable[bool]]]:
            yield changed

        connection.receive.side_effect = receive
        connection.send_text.side_effect = send
        monkeypatch.setattr(socket, "customer_changes", changes)
        await asyncio.wait_for(socket.customer_events(connection), timeout=2)

    asyncio.run(exercise())

    assert check.call_count == 2
    connection.accept.assert_awaited_once()
    assert [call.args for call in connection.send_text.await_args_list] == [
        (events.CHANGE,),
        (events.CHANGE,),
    ]
    if receive_type == "websocket.disconnect":
        connection.close.assert_not_awaited()
    else:
        connection.close.assert_awaited_once_with(code=1008)


@pytest.mark.parametrize(
    "confirmation",
    [None, {"type": "unexpected"}, {"type": "subscribe"}, RedisError("test")],
)
def test_redis_feed_requires_confirmation(
    monkeypatch: pytest.MonkeyPatch, confirmation: object
) -> None:
    subscription = AsyncMock()
    subscription.__aenter__.return_value = subscription
    replies = [confirmation, None, {"type": "ignore"}, {"type": "message"}]
    subscription.get_message.side_effect = replies
    monkeypatch.setattr(
        events, "subscriber", lambda: Mock(pubsub=Mock(return_value=subscription))
    )

    async def exercise() -> None:
        if confirmation != {"type": "subscribe"}:
            with pytest.raises(CustomerFeedUnavailable):
                async with events.subscribe_to_changes():
                    pytest.fail("Se aceptó una suscripción sin confirmación.")
            return

        async with events.subscribe_to_changes() as changed:
            assert not await changed()
            assert not await changed()
            assert await changed()

    asyncio.run(exercise())
    subscription.subscribe.assert_awaited_once_with(events.CHANNEL)


def test_redis_publish_failure_does_not_raise(
    monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    publish = Mock(side_effect=RedisError("internal redis error"))
    monkeypatch.setattr(events, "publisher", lambda: Mock(publish=publish))
    events.publish_change()
    publish.assert_called_once_with(events.CHANNEL, events.CHANGE)
    assert "No se pudo anunciar un cambio" in caplog.text
    assert "internal redis error" not in caplog.text


def test_socket_rechecks_idle_session_on_deadline(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    connection = create_autospec(WebSocket, instance=True)
    connection.headers = {"authorization": "Bearer synthetic"}
    check = Mock()
    monkeypatch.setattr(socket, "check_account_token", check)
    clock = iter([0, 2, 16, 16, 17])
    monkeypatch.setattr(socket, "monotonic", lambda: next(clock))

    async def exercise() -> None:
        finished = asyncio.Event()
        polls = 0

        async def receive() -> dict[str, str]:
            await finished.wait()
            return {"type": "websocket.disconnect"}

        async def changed() -> bool:
            nonlocal polls
            polls += 1
            if polls == 3:
                finished.set()
                await asyncio.sleep(0)
            return False

        @asynccontextmanager
        async def changes() -> AsyncIterator[Callable[[], Awaitable[bool]]]:
            yield changed

        connection.receive.side_effect = receive
        monkeypatch.setattr(socket, "customer_changes", changes)
        await asyncio.wait_for(socket.customer_events(connection), timeout=2)
        assert polls == 3

    asyncio.run(exercise())
    assert check.call_count == 2
    connection.send_text.assert_awaited_once_with(events.CHANGE)


def test_subscriber_connects_to_private_redis(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    connect = Mock()
    monkeypatch.setattr(AsyncRedis, "from_url", connect)
    events.subscriber.cache_clear()
    try:
        assert events.subscriber() is connect.return_value
        assert events.subscriber() is connect.return_value
        connect.assert_called_once_with(
            str(settings().BACKEND_REDIS_URL), socket_connect_timeout=1
        )
    finally:
        events.subscriber.cache_clear()
