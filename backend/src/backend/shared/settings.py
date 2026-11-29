"""Configuración privada del backend y conexión a PostgreSQL."""

from collections.abc import Mapping
from functools import cache
from os import environ
from pathlib import Path
from typing import Annotated, Self

from dotenv import dotenv_values
from pydantic import (
    AfterValidator,
    BaseModel,
    BeforeValidator,
    Field,
    HttpUrl,
    RedisDsn,
    SecretStr,
    ValidationError,
    model_validator,
)
from sqlalchemy import URL

ENV_FILE = Path(__file__).resolve().parents[3] / ".env"
Port = Annotated[int, Field(ge=1, le=65535)]


def verify_password(secret: SecretStr) -> SecretStr:
    if not secret.get_secret_value():
        raise ValueError("Contraseña vacía.")
    return secret


def verify_signing_key(secret: SecretStr) -> SecretStr:
    if len(secret.get_secret_value().encode()) < 32:
        raise ValueError("La clave debe contener al menos 32 bytes.")
    return secret


def optional_endpoint(value: object) -> object:
    return None if value == "" else value


class DatabaseSettings(BaseModel):
    BACKEND_DB_HOST: str = "db"
    BACKEND_DB_PORT: Port = 5432
    BACKEND_DB_NAME: str = "customers"
    BACKEND_DB_USER: str = "customers"
    BACKEND_DB_PASSWORD: Annotated[SecretStr, AfterValidator(verify_password)]
    BACKEND_DB_OPTIONS: str = ""
    BACKEND_DB_TIMEOUT_SECONDS: Annotated[int, Field(ge=1, le=60)] = 4
    BACKEND_DB_POOL_SIZE: Annotated[int, Field(ge=1, le=400)] = 5
    BACKEND_DB_POOL_OVERFLOW: Annotated[int, Field(ge=0, le=400)] = 10

    @property
    def database_url(self) -> URL:
        return URL.create(
            "postgresql+psycopg",
            username=self.BACKEND_DB_USER,
            password=self.BACKEND_DB_PASSWORD.get_secret_value(),
            host=self.BACKEND_DB_HOST,
            port=self.BACKEND_DB_PORT,
            database=self.BACKEND_DB_NAME,
            query={"options": self.BACKEND_DB_OPTIONS}
            if self.BACKEND_DB_OPTIONS
            else {},
        )


class BackendSettings(DatabaseSettings):
    BACKEND_WORKERS: Annotated[int, Field(ge=1, le=64)] = 1
    BACKEND_HTTP_CONCURRENCY: Annotated[int, Field(ge=1, le=1024)] = 32
    BACKEND_LOGIN_CONCURRENCY: Annotated[int, Field(ge=1, le=64)] = 2
    BACKEND_DB_MAX_CONNECTIONS: Annotated[int, Field(ge=20, le=1000)] = 100
    BACKEND_JWT_SECRET: Annotated[SecretStr, AfterValidator(verify_signing_key)]
    BACKEND_REDIS_URL: RedisDsn = Field(
        default_factory=lambda: RedisDsn("redis://redis:6379/0")
    )
    INFRA_OTEL_ENDPOINT: Annotated[
        HttpUrl | None, BeforeValidator(optional_endpoint)
    ] = None
    INFRA_ENVIRONMENT: Annotated[str, Field(min_length=1, max_length=32)] = "local"

    @model_validator(mode="after")
    def validate_connection_budget(self) -> Self:
        connections = self.BACKEND_WORKERS * (
            self.BACKEND_DB_POOL_SIZE + self.BACKEND_DB_POOL_OVERFLOW
        )
        if connections > self.BACKEND_DB_MAX_CONNECTIONS - 10:
            raise ValueError(
                "Los pools deben dejar diez conexiones libres en PostgreSQL."
            )
        return self


def load_settings[Model: DatabaseSettings](
    model: type[Model],
    source: Mapping[str, str],
    path: Path = ENV_FILE,
) -> Model:
    local = dotenv_values(path, interpolate=False)
    values = {
        key: source.get(key, local.get(key))
        for key in model.model_fields
        if key in source or key in local
    }
    try:
        return model.model_validate(values)
    except ValidationError as exc:
        errors = ", ".join(
            f"{'.'.join(map(str, error['loc']))} ({error['type']})"
            for error in exc.errors()
        )
        raise ValueError(f"Configuración del backend inválida: {errors}.") from None


@cache
def database_settings() -> DatabaseSettings:
    return load_settings(DatabaseSettings, environ)


@cache
def settings() -> BackendSettings:
    return load_settings(BackendSettings, environ)
