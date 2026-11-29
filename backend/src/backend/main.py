import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path
from time import perf_counter
from typing import Literal

from anyio.to_thread import current_default_thread_limiter
from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import HTMLResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from opentelemetry import trace
from opentelemetry.trace.propagation.tracecontext import TraceContextTextMapPropagator
from sqlalchemy import text
from sqlalchemy.exc import OperationalError, SQLAlchemyError
from sqlalchemy.exc import TimeoutError as PoolTimeout
from starlette.exceptions import HTTPException
from starlette.middleware.base import RequestResponseEndpoint

from backend.composition import login_throttle
from backend.modules.auth.presentation.http import router as auth_router
from backend.modules.customers.presentation.http import router as customers_router
from backend.modules.customers.presentation.socket import router as socket_router
from backend.shared.admission import BusinessAdmission
from backend.shared.database import engine
from backend.shared.errors import DuplicateEmail, ServiceError
from backend.shared.http import FieldError, error_response, request_id, responses
from backend.shared.settings import settings
from backend.shared.telemetry import SCOPE, configure, record_http


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    configure()
    current_default_thread_limiter().total_tokens = (
        settings().BACKEND_HTTP_CONCURRENCY + 8
    )
    yield


app = FastAPI(
    lifespan=lifespan,
    title="API de clientes",
    description="Registro y administración de clientes con acceso JWT.",
    docs_url=None,
    redoc_url=None,
    version="1.0.0",
)
app.include_router(auth_router)
app.include_router(customers_router)
app.include_router(socket_router)
app.add_middleware(BusinessAdmission)
if Path("swagger").is_dir():
    app.mount("/swagger", StaticFiles(directory="swagger"), name="swagger")


@app.middleware("http")
async def private_cache_policy(
    request: Request, call_next: RequestResponseEndpoint
) -> Response:
    identifier = request_id(request)
    method = (
        request.method
        if request.method in {"GET", "POST", "PATCH", "HEAD", "OPTIONS"}
        else "OTHER"
    )
    parent = TraceContextTextMapPropagator().extract(
        {"traceparent": request.headers.get("traceparent", "")}
    )
    start = perf_counter()
    tracer = trace.get_tracer(SCOPE)
    with tracer.start_as_current_span(
        method,
        context=parent,
        kind=trace.SpanKind.SERVER,
        record_exception=False,
        set_status_on_exception=False,
    ) as span:
        status = 500
        try:
            response = await call_next(request)
            status = response.status_code
            response.headers["X-Request-Id"] = identifier
            if request.url.path.startswith(("/auth/", "/customers")):
                response.headers["Cache-Control"] = "no-store"
            return response
        finally:
            route = getattr(request.scope.get("route"), "path", "unmatched")
            span.update_name(f"{method} {route}")
            span.set_attributes(
                {"http.route": route, "http.response.status_code": status}
            )
            if status >= 500:
                span.set_status(trace.StatusCode.ERROR)
            record_http(
                method, route, status, (perf_counter() - start) * 1000, identifier
            )


@app.get("/docs", include_in_schema=False)
def docs() -> HTMLResponse:
    from fastapi.openapi.docs import get_swagger_ui_html

    return get_swagger_ui_html(
        openapi_url="/openapi.json",
        title="Documentación de la API",
        swagger_js_url="/swagger/swagger-ui-bundle.js",
        swagger_css_url="/swagger/swagger-theme.css",
        swagger_favicon_url="/swagger/favicon-32x32.png",
        swagger_ui_parameters={"persistAuthorization": False, "validatorUrl": None},
    )


@app.exception_handler(ServiceError)
async def service_error(request: Request, exc: ServiceError) -> JSONResponse:
    headers = (
        {"WWW-Authenticate": "Bearer"}
        if exc.status == 401 and request.url.path != "/auth/token"
        else {}
    )
    if exc.retry_after is not None:
        headers["Retry-After"] = str(exc.retry_after)
    code = {
        401: "unauthorized",
        404: "not_found",
        409: "conflict",
        429: "rate_limited",
        503: "unavailable",
    }.get(exc.status, "internal_error")
    details = (
        [FieldError(field="email", code="duplicate_email", message=exc.message)]
        if isinstance(exc, DuplicateEmail)
        else []
    )
    return error_response(
        request, exc.status, code, exc.message, details=details, headers=headers
    )


@app.exception_handler(RequestValidationError)
async def validation_error(
    request: Request, exc: RequestValidationError
) -> JSONResponse:
    public = {
        "name",
        "email",
        "status",
        "customer_id",
        "search",
        "page",
        "page_size",
        "username",
        "password",
        "grant_type",
    }
    details = []
    for item in exc.errors():
        field = next(iter(item["loc"][1:]), "")
        details.append(
            FieldError(
                field=field
                if isinstance(field, str) and field in public
                else "request",
                code="invalid_field",
                message="Valor faltante o inválido.",
            )
        )
    code = "validation_error"
    if request.url.path == "/auth/token" and any(
        detail.field == "grant_type" for detail in details
    ):
        code = "unsupported_grant_type"
    return error_response(
        request, 422, code, "Revisa los datos proporcionados.", details=details
    )


@app.exception_handler(HTTPException)
async def http_error(request: Request, exc: HTTPException) -> JSONResponse:
    code, message = {
        404: ("not_found", "El recurso solicitado no existe."),
        405: ("method_not_allowed", "El método no está permitido."),
    }.get(exc.status_code, ("http_error", "No se pudo completar la solicitud."))
    return error_response(request, exc.status_code, code, message, headers=exc.headers)


@app.exception_handler(OperationalError)
@app.exception_handler(PoolTimeout)
async def unavailable(request: Request, _: SQLAlchemyError) -> JSONResponse:
    return error_response(
        request, 503, "unavailable", "La base de datos no está disponible."
    )


@app.exception_handler(Exception)
@app.exception_handler(SQLAlchemyError)
async def unexpected_error(request: Request, exc: Exception) -> JSONResponse:
    logging.getLogger(__name__).error("Falló una solicitud (%s).", type(exc).__name__)
    return error_response(request, 500, "internal_error", "Ocurrió un error interno.")


@app.get("/health", summary="Comprobar disponibilidad", responses=responses(503))
def health() -> dict[str, Literal["ok"]]:
    with engine().connect() as connection:
        connection.execute(text("SELECT 1"))
    login_throttle().check_health()
    return {"status": "ok"}
