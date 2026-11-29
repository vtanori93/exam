from pathlib import Path

import pytest

from backend.shared.settings import BackendSettings, load_settings


def test_process_precedence_and_url_literal(tmp_path: Path) -> None:
    file = tmp_path / ".env"
    password = "valor $literal # @:/ con espacios"
    file.write_text(f"BACKEND_DB_PASSWORD='{password}'\nBACKEND_DB_HOST=local\n")
    settings = load_settings(
        BackendSettings,
        {"BACKEND_DB_HOST": "injected", "BACKEND_JWT_SECRET": "s" * 32},
        file,
    )
    assert settings.database_url.host == "injected"
    assert settings.database_url.password == password
    assert password not in str(settings.database_url)


def test_invalid_configuration_redacts_input(tmp_path: Path) -> None:
    marker = "synthetic-private-marker"
    with pytest.raises(ValueError, match="BACKEND_JWT_SECRET") as error:
        load_settings(
            BackendSettings,
            {"BACKEND_DB_PASSWORD": marker, "BACKEND_JWT_SECRET": marker},
            tmp_path / ".env",
        )
    assert marker not in str(error.value)


def test_workers_reserve_connections_for_other_database_clients(tmp_path: Path) -> None:
    with pytest.raises(ValueError, match="Configuración del backend inválida"):
        load_settings(
            BackendSettings,
            {
                "BACKEND_DB_PASSWORD": "synthetic",
                "BACKEND_JWT_SECRET": "s" * 32,
                "BACKEND_WORKERS": "7",
            },
            tmp_path / ".env",
        )


def test_accepts_empty_telemetry_endpoint_and_disables_export() -> None:
    settings = BackendSettings.model_validate(
        {
            "BACKEND_DB_PASSWORD": "synthetic-only",
            "BACKEND_JWT_SECRET": "synthetic-configuration-signing-key",
            "INFRA_OTEL_ENDPOINT": "",
        }
    )
    assert settings.INFRA_OTEL_ENDPOINT is None


def test_rejects_empty_database_password(tmp_path: Path) -> None:
    with pytest.raises(ValueError, match="BACKEND_DB_PASSWORD"):
        load_settings(
            BackendSettings,
            {"BACKEND_DB_PASSWORD": "", "BACKEND_JWT_SECRET": "s" * 32},
            tmp_path / ".env",
        )
