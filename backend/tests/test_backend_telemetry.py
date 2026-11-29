import logging
from unittest.mock import Mock

import pytest
from opentelemetry import metrics, trace
from sqlalchemy import create_engine, text
from sqlalchemy.exc import SQLAlchemyError

from backend.shared import telemetry
from backend.shared.settings import BackendSettings


def test_telemetry_configures_all_signals_on_the_collector(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    config = BackendSettings.model_validate(
        {
            "BACKEND_DB_PASSWORD": "synthetic",
            "BACKEND_JWT_SECRET": "synthetic-configuration-signing-key",
            "INFRA_OTEL_ENDPOINT": "http://collector.test:4318",
            "INFRA_ENVIRONMENT": "test",
        }
    )
    monkeypatch.setattr(telemetry, "settings", lambda: config)
    signals = {
        "traces": Mock(),
        "metrics": Mock(),
        "logs": Mock(),
    }
    monkeypatch.setattr(telemetry, "OTLPSpanExporter", signals["traces"])
    monkeypatch.setattr(telemetry, "OTLPMetricExporter", signals["metrics"])
    monkeypatch.setattr(telemetry, "OTLPLogExporter", signals["logs"])

    trace_instance, meter_instance, log_instance = Mock(), Mock(), Mock()
    monkeypatch.setattr(telemetry, "TracerProvider", Mock(return_value=trace_instance))
    monkeypatch.setattr(telemetry, "MeterProvider", Mock(return_value=meter_instance))
    monkeypatch.setattr(telemetry, "LoggerProvider", Mock(return_value=log_instance))
    monkeypatch.setattr(telemetry, "BatchSpanProcessor", Mock())
    monkeypatch.setattr(telemetry, "PeriodicExportingMetricReader", Mock())
    monkeypatch.setattr(telemetry, "BatchLogRecordProcessor", Mock())
    tracer_provider, meter_provider, logger_provider = Mock(), Mock(), Mock()
    monkeypatch.setattr(trace, "set_tracer_provider", tracer_provider)
    monkeypatch.setattr(metrics, "set_meter_provider", meter_provider)
    monkeypatch.setattr(telemetry, "set_logger_provider", logger_provider)
    monkeypatch.setattr(logging.getLogger("opentelemetry.exporter"), "setLevel", Mock())

    telemetry.configure()

    for name, exporter in signals.items():
        exporter.assert_called_once_with(
            endpoint=f"http://collector.test:4318/v1/{name}", timeout=2
        )
    tracer_provider.assert_called_once_with(trace_instance)
    meter_provider.assert_called_once_with(meter_instance)
    logger_provider.assert_called_once_with(log_instance)


def test_database_metrics_report_failures_without_sql(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    meter = Mock()
    monkeypatch.setattr(metrics, "get_meter", Mock(return_value=meter))
    database = create_engine("sqlite+pysqlite:///:memory:")
    telemetry.instrument_database(database)
    try:
        with database.connect() as connection:
            assert connection.scalar(text("SELECT 1")) == 1
            with pytest.raises(SQLAlchemyError):
                connection.execute(text("SELECT private_column FROM missing_table"))
            assert telemetry.SQL_KEY not in connection.info
    finally:
        database.dispose()

    recorded = meter.create_histogram.return_value.record.call_args_list
    assert len(recorded) == 2
    assert [call.args[1] for call in recorded] == [
        {"outcome": "success"},
        {"outcome": "error"},
    ]


def test_database_metrics_ignore_missing_span_or_connection(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from sqlalchemy.engine import ExceptionContext

    meter = Mock()
    monkeypatch.setattr(metrics, "get_meter", meter)
    context = Mock(spec=ExceptionContext)
    context.connection = None
    telemetry._query_failed(context)

    database = create_engine("sqlite+pysqlite:///:memory:")
    try:
        with database.connect() as connection:
            context.connection = connection
            telemetry._query_failed(context)
            connection.invalidate()
            telemetry._query_failed(context)
    finally:
        database.dispose()
    meter.assert_not_called()
