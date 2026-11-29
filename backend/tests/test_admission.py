import asyncio

from fastapi import FastAPI
from httpx2 import ASGITransport, AsyncClient

from backend.shared.admission import BusinessAdmission
from backend.shared.http import ErrorOutput, OAuthError


def test_capacity_limits_requests_and_recovers() -> None:
    async def scenario() -> None:
        release = asyncio.Event()
        admitted: asyncio.Queue[None] = asyncio.Queue()
        app = FastAPI()
        app.add_middleware(BusinessAdmission, limit=2, login_limit=1)

        @app.get("/customers")
        @app.post("/auth/token")
        async def listing() -> dict[str, bool]:
            admitted.put_nowait(None)
            await release.wait()
            return {"ok": True}

        @app.get("/health")
        async def health() -> dict[str, str]:
            return {"status": "ok"}

        async with AsyncClient(
            transport=ASGITransport(app=app), base_url="http://test"
        ) as client:
            async with asyncio.TaskGroup() as tasks:
                first = tasks.create_task(client.get("/customers"))
                second = tasks.create_task(client.get("/customers"))
                try:
                    await asyncio.wait_for(admitted.get(), 2)
                    await asyncio.wait_for(admitted.get(), 2)
                    busy = await client.get("/customers")
                    assert busy.status_code == 503
                    assert busy.headers["Retry-After"] == "1"
                    assert (
                        ErrorOutput.model_validate_json(busy.content).error.code
                        == "unavailable"
                    )
                    oauth = await client.post("/auth/token")
                    assert oauth.status_code == 503
                    assert (
                        OAuthError.model_validate_json(oauth.content).error
                        == "unavailable"
                    )
                    assert (await client.get("/health")).status_code == 200
                finally:
                    release.set()
            assert first.result().status_code == second.result().status_code == 200
            release.clear()
            async with asyncio.TaskGroup() as tasks:
                login = tasks.create_task(client.post("/auth/token"))
                try:
                    await asyncio.wait_for(admitted.get(), 2)
                    assert (await client.post("/auth/token")).status_code == 503
                    read = tasks.create_task(client.get("/customers"))
                    await asyncio.wait_for(admitted.get(), 2)
                finally:
                    release.set()
            assert login.result().status_code == read.result().status_code == 200
            assert (await client.get("/customers")).status_code == 200

    asyncio.run(scenario())
