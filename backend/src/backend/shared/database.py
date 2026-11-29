from functools import cache

from sqlalchemy import Engine, create_engine
from sqlalchemy.orm import DeclarativeBase

from backend.shared.settings import database_settings
from backend.shared.telemetry import instrument_database


class Base(DeclarativeBase):
    pass


@cache
def engine() -> Engine:
    config = database_settings()
    database = create_engine(
        config.database_url,
        pool_pre_ping=True,
        pool_size=config.BACKEND_DB_POOL_SIZE,
        max_overflow=config.BACKEND_DB_POOL_OVERFLOW,
        pool_timeout=config.BACKEND_DB_TIMEOUT_SECONDS,
        connect_args={"connect_timeout": config.BACKEND_DB_TIMEOUT_SECONDS},
    )

    instrument_database(database)
    return database
