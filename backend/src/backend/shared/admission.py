"""Acota el trabajo HTTP de negocio admitido por cada proceso."""

from asyncio import Semaphore
from contextlib import nullcontext

from starlette.requests import Request
from starlette.types import ASGIApp, Receive, Scope, Send

from backend.shared.http import error_response
from backend.shared.settings import settings


class BusinessAdmission:
    def __init__(
        self, app: ASGIApp, limit: int | None = None, login_limit: int | None = None
    ) -> None:
        self.app = app
        self.slots = Semaphore(
            settings().BACKEND_HTTP_CONCURRENCY if limit is None else limit
        )
        self.logins = Semaphore(
            settings().BACKEND_LOGIN_CONCURRENCY if login_limit is None else login_limit
        )

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http" or not scope["path"].startswith(
            ("/auth/", "/customers")
        ):
            await self.app(scope, receive, send)
            return
        is_login = scope["path"] == "/auth/token" and scope["method"] == "POST"
        if self.slots.locked() or (is_login and self.logins.locked()):
            response = error_response(
                Request(scope),
                503,
                "unavailable",
                "El servicio está ocupado. Inténtalo de nuevo en un momento.",
                headers={"Retry-After": "1"},
            )
            await response(scope, receive, send)
            return
        async with self.slots, self.logins if is_login else nullcontext():
            await self.app(scope, receive, send)
