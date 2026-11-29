from collections.abc import Mapping
from datetime import UTC, datetime
from typing import Literal
from uuid import uuid4

from fastapi import Request
from fastapi.responses import JSONResponse
from opentelemetry import trace
from pydantic import BaseModel


class Pagination(BaseModel):
    page: int
    page_size: int
    total_items: int
    total_pages: int
    has_next: bool
    has_previous: bool


class ResponseMeta(BaseModel):
    request_id: str
    trace_id: str | None
    timestamp: datetime
    pagination: Pagination | None


class SuccessOutput[T](BaseModel):
    success: Literal[True] = True
    data: T
    error: None = None
    meta: ResponseMeta


class FieldError(BaseModel):
    field: str
    code: str
    message: str


class ErrorDetail(BaseModel):
    code: str
    message: str
    details: list[FieldError]


class ErrorOutput(BaseModel):
    success: Literal[False] = False
    data: None = None
    error: ErrorDetail
    meta: ResponseMeta


class OAuthError(BaseModel):
    error: str
    error_description: str


def request_id(request: Request) -> str:
    value: object = getattr(request.state, "request_id", None)
    if isinstance(value, str):
        return value
    identifier = uuid4().hex
    request.state.request_id = identifier
    return identifier


def metadata(request: Request, pagination: Pagination | None = None) -> ResponseMeta:
    span = trace.get_current_span().get_span_context()
    return ResponseMeta(
        request_id=request_id(request),
        trace_id=f"{span.trace_id:032x}" if span.is_valid else None,
        timestamp=datetime.now(UTC),
        pagination=pagination,
    )


def error_response(
    request: Request,
    status: int,
    code: str,
    message: str,
    *,
    details: list[FieldError] | None = None,
    headers: Mapping[str, str] | None = None,
) -> JSONResponse:
    if request.url.path == "/auth/token":
        oauth = {
            "unauthorized": "invalid_grant",
            "validation_error": "invalid_request",
        }.get(code, code)
        output = OAuthError(error=oauth, error_description=message).model_dump(
            mode="json"
        )
        status = (
            400
            if oauth in {"invalid_grant", "invalid_request", "unsupported_grant_type"}
            else status
        )
    else:
        output = ErrorOutput(
            error=ErrorDetail(code=code, message=message, details=details or []),
            meta=metadata(request),
        ).model_dump(mode="json")
    return JSONResponse(
        output, status, headers={**(headers or {}), "X-Request-Id": request_id(request)}
    )


def responses(*codes: int, oauth: bool = False) -> dict[int | str, dict[str, object]]:
    descriptions = {
        400: "Solicitud OAuth2 inválida o credenciales rechazadas.",
        401: "La sesión no es válida.",
        404: "El recurso solicitado no existe.",
        409: "El correo ya está registrado.",
        429: "Demasiados intentos. Retry-After indica la espera en segundos.",
        422: "Revisa los datos proporcionados.",
        500: "Ocurrió un error interno.",
        503: "El servicio no está disponible.",
    }
    result: dict[int | str, dict[str, object]] = {
        code: {
            "model": OAuthError if oauth else ErrorOutput,
            "description": descriptions[code],
        }
        for code in dict.fromkeys((*codes, 500, 503))
    }
    if oauth:
        result["4XX"] = {
            "model": OAuthError,
            "description": "Error de la solicitud OAuth2.",
        }
    return result
