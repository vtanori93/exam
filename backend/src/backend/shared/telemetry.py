"""Instrumentos de infraestructura con atributos de baja cardinalidad."""

import json
import logging
from datetime import UTC, datetime
from time import perf_counter
from typing import TYPE_CHECKING

from opentelemetry import metrics, trace
from opentelemetry._logs import (
    LogRecord,
    SeverityNumber,
    get_logger,
    set_logger_provider,
)
from opentelemetry.context import get_current
from opentelemetry.exporter.otlp.proto.http._log_exporter import OTLPLogExporter
from opentelemetry.exporter.otlp.proto.http.metric_exporter import OTLPMetricExporter
from opentelemetry.exporter.otlp.proto.http.trace_exporter import OTLPSpanExporter
from opentelemetry.sdk._logs import LoggerProvider
from opentelemetry.sdk._logs.export import BatchLogRecordProcessor
from opentelemetry.sdk.metrics import MeterProvider
from opentelemetry.sdk.metrics.export import PeriodicExportingMetricReader
from opentelemetry.sdk.resources import Resource
from opentelemetry.sdk.trace import TracerProvider
from opentelemetry.sdk.trace.export import BatchSpanProcessor
from sqlalchemy import Engine, event
from sqlalchemy.engine import Connection, ExceptionContext
from sqlalchemy.engine.interfaces import ExecutionContext

from backend.shared.settings import settings

if TYPE_CHECKING:
    from opentelemetry.trace import Span

SERVICE = "customer-backend"
SCOPE = "customer.portal"
SQL_KEY = "customer.telemetry.sql"


def configure() -> None:
    config = settings()
    endpoint = config.INFRA_OTEL_ENDPOINT
    if not endpoint:
        return
    base_url = str(endpoint).rstrip("/")
    resource = Resource.create(
        {
            "service.name": SERVICE,
            "service.version": "1.0.0",
            "deployment.environment.name": config.INFRA_ENVIRONMENT,
        }
    )
    tracing = TracerProvider(resource=resource)
    tracing.add_span_processor(
        BatchSpanProcessor(
            OTLPSpanExporter(endpoint=f"{base_url}/v1/traces", timeout=2),
            max_queue_size=512,
            max_export_batch_size=128,
            schedule_delay_millis=1000,
        )
    )
    trace.set_tracer_provider(tracing)
    reader = PeriodicExportingMetricReader(
        OTLPMetricExporter(endpoint=f"{base_url}/v1/metrics", timeout=2),
        export_interval_millis=3000,
        export_timeout_millis=2000,
    )
    metrics.set_meter_provider(
        MeterProvider(resource=resource, metric_readers=[reader])
    )
    logs = LoggerProvider(resource=resource)
    logs.add_log_record_processor(
        BatchLogRecordProcessor(
            OTLPLogExporter(endpoint=f"{base_url}/v1/logs", timeout=2),
            max_queue_size=512,
            max_export_batch_size=128,
            schedule_delay_millis=1000,
        )
    )
    set_logger_provider(logs)
    logging.getLogger("opentelemetry.exporter").setLevel(logging.CRITICAL)


def record_http(
    method: str, route: str, status: int, elapsed: float, request_id: str
) -> None:
    labels = {"method": method, "route": route, "status_class": f"{status // 100}xx"}
    meter = metrics.get_meter(SCOPE)
    meter.create_counter("portal.http.requests").add(1, labels)
    meter.create_histogram("portal.http.duration", unit="ms").record(elapsed, labels)
    fields: dict[str, str | int | float] = {
        **labels,
        "status": status,
        "duration_ms": elapsed,
    }
    active = trace.get_current_span().get_span_context()
    record = {
        **fields,
        "time": datetime.now(UTC).isoformat(),
        "level": "INFO",
        "service": SERVICE,
        "event": "Solicitud HTTP completada",
        "request_id": request_id,
        "trace_id": format(active.trace_id, "032x") if active.is_valid else None,
        "span_id": format(active.span_id, "016x") if active.is_valid else None,
    }
    get_logger(SCOPE).emit(
        LogRecord(
            body=json.dumps(record, ensure_ascii=False),
            severity_number=SeverityNumber.INFO,
            attributes=fields,
            context=get_current(),
        )
    )


def _start_query(
    connection: Connection,
    _cursor: object,
    _statement: object,
    _params: object,
    _context: ExecutionContext,
    _multiple: bool,
) -> None:
    span = trace.get_tracer(SCOPE).start_span(
        "PostgreSQL",
        kind=trace.SpanKind.CLIENT,
        attributes={"db.system.name": "postgresql"},
    )
    connection.info[SQL_KEY] = (span, perf_counter())


def _finish_query(connection: Connection, failed: bool) -> None:
    entry: tuple[Span, float] | None = connection.info.pop(SQL_KEY, None)
    if entry is None:
        return
    span, start = entry
    labels = {"outcome": "error" if failed else "success"}
    span.set_attributes(labels)
    if failed:
        span.set_status(trace.StatusCode.ERROR)
    span.end()
    metrics.get_meter(SCOPE).create_histogram("portal.db.duration", unit="ms").record(
        (perf_counter() - start) * 1000, labels
    )


def _query_succeeded(
    connection: Connection,
    _cursor: object,
    _statement: object,
    _params: object,
    _context: ExecutionContext,
    _multiple: bool,
) -> None:
    _finish_query(connection, False)


def _query_failed(context: ExceptionContext) -> None:
    if context.connection is not None and not context.connection.invalidated:
        _finish_query(context.connection, True)


def instrument_database(database: Engine) -> None:
    event.listen(database, "before_cursor_execute", _start_query)
    event.listen(database, "after_cursor_execute", _query_succeeded)
    event.listen(database, "handle_error", _query_failed)
