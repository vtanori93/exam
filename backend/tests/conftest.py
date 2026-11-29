from collections.abc import Iterator
from uuid import uuid4

import pytest
from alembic import command
from alembic.config import Config
from sqlalchemy import Engine, create_engine, text
from sqlalchemy.orm import Session

from backend.composition import passwords, tokens
from backend.modules.auth.infrastructure.repository import AccountRow
from backend.shared.database import engine
from backend.shared.settings import database_settings, settings

USERNAME = "synthetic-tester"
PASSWORD = "synthetic-only-for-tests-42"


@pytest.fixture(scope="module")
def postgres_database() -> Iterator[Engine]:
    database_name = f"test_{uuid4().hex}"
    admin = create_engine(
        database_settings().database_url, isolation_level="AUTOCOMMIT"
    )
    try:
        with admin.connect() as connection:
            connection.execute(text(f'CREATE DATABASE "{database_name}"'))
        try:
            with pytest.MonkeyPatch.context() as patch:
                patch.setenv("BACKEND_DB_NAME", database_name)
                patch.setenv("BACKEND_DB_OPTIONS", "")
                database_settings.cache_clear()
                settings.cache_clear()
                engine.cache_clear()
                configured_engine = engine()
                try:
                    yield configured_engine
                finally:
                    configured_engine.dispose()
                    engine.cache_clear()
                    tokens.cache_clear()
                    database_settings.cache_clear()
                    settings.cache_clear()
        finally:
            with admin.connect() as connection:
                connection.execute(text(f'DROP DATABASE "{database_name}"'))
    finally:
        admin.dispose()


@pytest.fixture(scope="module")
def database(postgres_database: Engine) -> None:
    command.upgrade(Config("alembic.ini"), "head")
    with Session(postgres_database) as session, session.begin():
        session.add(
            AccountRow(
                id=uuid4(),
                username=USERNAME,
                active=True,
                password_hash=passwords().hash(PASSWORD),
            )
        )
