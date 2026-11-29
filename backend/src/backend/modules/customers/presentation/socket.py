import asyncio
from contextlib import suppress
from time import monotonic

from fastapi import APIRouter, WebSocket, WebSocketDisconnect
from starlette.concurrency import run_in_threadpool

from backend.composition import (
    CUSTOMER_INVALIDATION,
    check_account_token,
    customer_changes,
)
from backend.shared.errors import CustomerFeedUnavailable, Unauthorized

router = APIRouter()


@router.websocket("/internal/customers/events")
async def customer_events(socket: WebSocket) -> None:
    scheme, _, token = socket.headers.get("authorization", "").partition(" ")
    if scheme.lower() != "bearer" or not token:
        await socket.close(code=1008)
        return

    try:
        await run_in_threadpool(check_account_token, token)
        async with customer_changes() as changed:
            await socket.accept()
            await socket.send_text(CUSTOMER_INVALIDATION)
            next_check = monotonic() + 15
            receiving = asyncio.create_task(socket.receive())
            try:
                while not receiving.done():
                    event = await changed()
                    if event or monotonic() >= next_check:
                        await run_in_threadpool(check_account_token, token)
                        next_check = monotonic() + 15
                    if event:
                        await socket.send_text(CUSTOMER_INVALIDATION)
                if receiving.result()["type"] != "websocket.disconnect":
                    await socket.close(code=1008)
            finally:
                receiving.cancel()
                with suppress(asyncio.CancelledError):
                    await receiving
    except Unauthorized:
        with suppress(WebSocketDisconnect):
            await socket.close(code=1008)
    except CustomerFeedUnavailable:
        with suppress(WebSocketDisconnect):
            await socket.close(code=1011)
    except WebSocketDisconnect:
        return
