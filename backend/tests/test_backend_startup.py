import io
import json
import runpy
import sys
from unittest.mock import Mock

import pytest
from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session

from backend import bootstrap
from backend.composition import passwords
from backend.modules.auth.infrastructure.repository import AccountRow
from backend.shared.database import engine


def test_create_and_reset_accounts(database: None) -> None:
    original = "synthetic-original"
    changed = "synthetic-changed"
    names = ("first-test", "second-test")
    try:
        for username in names:
            bootstrap.configure_account("create", username, original)
        with pytest.raises(IntegrityError):
            bootstrap.configure_account("create", names[0], changed)
        with pytest.raises(ValueError, match="no existe"):
            bootstrap.configure_account("reset", "missing-test", changed)

        with Session(engine()) as session:
            first = session.scalar(
                select(AccountRow).where(AccountRow.username == names[0])
            )
            assert first is not None and first.active
            assert passwords().verify(original, first.password_hash)
            account_id = first.id

        bootstrap.configure_account("reset", names[0], changed)
        with Session(engine()) as session:
            current = session.get(AccountRow, account_id)
            second = session.scalar(
                select(AccountRow).where(AccountRow.username == names[1])
            )
            assert current is not None and second is not None
            assert passwords().verify(changed, current.password_hash)
            assert passwords().verify(original, second.password_hash)
    finally:
        with Session(engine()) as session, session.begin():
            session.execute(delete(AccountRow).where(AccountRow.username.in_(names)))


@pytest.mark.parametrize(
    ("operation", "payload", "exception", "code", "message"),
    [
        ("create", "{}", None, 2, "Entrada de credenciales inválida."),
        (
            "create",
            json.dumps({"username": "x", "password": "synthetic-password"}),
            None,
            2,
            "Usa de 3 a 64",
        ),
        (
            "create",
            json.dumps({"username": "Valid-User", "password": "synthetic-password"}),
            IntegrityError("statement", None, Exception("test")),
            2,
            "No se pudo crear la cuenta.",
        ),
        (
            "create",
            json.dumps({"username": "Valid-User", "password": "synthetic-password"}),
            None,
            0,
            "Cuenta creada.",
        ),
        (
            "create",
            json.dumps({"username": "Valid-User", "password": "synthetic-password"}),
            SQLAlchemyError("test"),
            2,
            "No se pudo guardar la cuenta en PostgreSQL.",
        ),
        (
            "reset",
            json.dumps({"username": "Valid-User", "password": "synthetic-password"}),
            None,
            0,
            "Contraseña actualizada.",
        ),
    ],
)
def test_bootstrap_cli(
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
    operation: str,
    payload: str,
    exception: Exception | None,
    code: int,
    message: str,
) -> None:
    configure = Mock(side_effect=exception)
    monkeypatch.setattr(bootstrap, "configure_account", configure)
    monkeypatch.setattr(sys, "argv", ["bootstrap", operation])
    monkeypatch.setattr(sys, "stdin", io.StringIO(payload))

    assert bootstrap.main() == code

    captured = capsys.readouterr()
    assert message in (captured.out if code == 0 else captured.err)
    if code == 0 or exception is not None:
        configure.assert_called_once_with(operation, "valid-user", "synthetic-password")
    else:
        configure.assert_not_called()


def test_serve_passes_concurrency_settings_to_uvicorn(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    run = Mock()
    monkeypatch.setattr("uvicorn.run", run)
    runpy.run_module("backend.serve")
    run.assert_not_called()

    runpy.run_module("backend.serve", run_name="__main__")
    run.assert_called_once()
    assert run.call_args.args == ("backend.main:app",)
    assert run.call_args.kwargs["workers"] >= 1
    assert run.call_args.kwargs["ws_max_size"] == 1024


def test_bootstrap_cli_returns_application_status_as_process_exit(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.delitem(sys.modules, "backend.bootstrap")
    monkeypatch.setattr(sys, "argv", ["bootstrap", "create"])
    monkeypatch.setattr(sys, "stdin", io.StringIO("{}"))
    with pytest.raises(SystemExit) as caught:
        runpy.run_module("backend.bootstrap", run_name="__main__")
    assert caught.value.code == 2
