"""Arranca FastAPI con el número configurado de procesos."""

import uvicorn

from backend.shared.settings import settings

if __name__ == "__main__":
    uvicorn.run(
        "backend.main:app",
        host="0.0.0.0",
        port=8000,
        workers=settings().BACKEND_WORKERS,
        access_log=False,
        ws="websockets-sansio",
        ws_max_size=1024,
        ws_per_message_deflate=False,
    )
