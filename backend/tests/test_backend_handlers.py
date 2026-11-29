import asyncio
import runpy
import sys
from pathlib import Path
from unittest.mock import Mock

import pytest
from fastapi import Request
from fastapi.exceptions import RequestValidationError
from fastapi.testclient import TestClient
from sqlalchemy.exc import SQLAlchemyError, TimeoutError

from backend import composition, main
from backend.shared.database import engine
from backend.shared.errors import CustomerFeedUnavailable
from backend.shared.http import ErrorOutput, OAuthError


def test_health_swagger_and_unmatched_route(database: None) -> None:
    with TestClient(main.app) as client:
        health = client.get("/health")
        assert health.json() == {"status": "ok"}
        assert "Cache-Control" not in health.headers
        docs = client.get("/docs")
        assert docs.status_code == 200
        assert "/swagger/swagger-theme.css" in docs.text
        missing = client.delete("/resource-does-not-exist")
        assert missing.status_code == 404
        assert (
            ErrorOutput.model_validate_json(missing.content).error.code == "not_found"
        )
        invalid_method = client.put("/health")
        assert invalid_method.status_code == 405
        assert invalid_method.headers["Allow"] == "GET"


@pytest.mark.parametrize(
    ("failure", "status", "code"),
    [
        (TimeoutError("sql-pool"), 503, "unavailable"),
        (SQLAlchemyError("sql-details"), 500, "internal_error"),
        (RuntimeError("private-details"), 500, "internal_error"),
    ],
)
def test_http_errors_are_sanitized(
    monkeypatch: pytest.MonkeyPatch, failure: Exception, status: int, code: str
) -> None:
    monkeypatch.setattr(main, "engine", Mock(side_effect=failure))
    with TestClient(main.app, raise_server_exceptions=False) as client:
        response = client.get("/health")
    assert response.status_code == status
    assert str(failure) not in response.text
    assert ErrorOutput.model_validate_json(response.content).error.code == code


def test_websocket_session_check_maps_database_errors(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    failure = SQLAlchemyError("database failure")
    monkeypatch.setattr(composition, "engine", Mock(side_effect=failure))
    with pytest.raises(CustomerFeedUnavailable) as caught:
        composition.check_account_token("synthetic")
    assert caught.value.__cause__ is failure


def test_websocket_session_check_accepts_signed_active_account(database: None) -> None:
    from conftest import USERNAME
    from sqlalchemy.orm import Session

    from backend.modules.auth.infrastructure.repository import AccountRepository

    with Session(engine()) as session:
        account = AccountRepository(session).by_username(USERNAME)
        assert account is not None
    composition.check_account_token(composition.tokens().issue(account.id))


def test_swagger_assets_are_mounted_when_packaged(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    assets = tmp_path / "swagger"
    assets.mkdir()
    (assets / "swagger-theme.css").write_text("body { color: black; }")
    monkeypatch.chdir(tmp_path)
    monkeypatch.delitem(sys.modules, "backend.main")
    loaded = runpy.run_module("backend.main")
    with TestClient(loaded["app"]) as client:
        assert client.get("/swagger/swagger-theme.css").text == "body { color: black; }"


def test_validation_preserves_oauth_grant_error() -> None:
    request = Request(
        {"type": "http", "scheme": "http", "path": "/auth/token", "headers": []}
    )
    failure = RequestValidationError(
        [{"loc": ("body", "grant_type"), "type": "literal_error"}]
    )
    response = asyncio.run(main.validation_error(request, failure))
    assert response.status_code == 400
    assert (
        OAuthError.model_validate_json(bytes(response.body)).error
        == "unsupported_grant_type"
    )
