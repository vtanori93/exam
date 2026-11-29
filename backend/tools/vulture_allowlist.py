"""Referencias descubiertas en ejecución por FastAPI, Pydantic, AnyIO y los enums."""

from anyio import CapacityLimiter

from backend import main
from backend.modules.auth.infrastructure.repository import AccountRow
from backend.modules.auth.presentation import http as auth
from backend.modules.customers.domain.customer import Status
from backend.modules.customers.presentation import http as customers
from backend.modules.customers.presentation.socket import customer_events
from backend.shared.http import (
    ErrorDetail,
    ErrorOutput,
    FieldError,
    OAuthError,
    Pagination,
    ResponseMeta,
    SuccessOutput,
)
from backend.shared.settings import BackendSettings

_framework_entries = (
    customer_events,
    main.private_cache_policy,
    main.docs,
    main.service_error,
    main.validation_error,
    main.unavailable,
    main.http_error,
    main.unexpected_error,
    main.health,
    auth.me,
    customers.create,
    customers.listing,
    customers.detail,
    customers.status_change,
    customers.CreateCustomer.normalize_email,
    BackendSettings.validate_connection_budget,
)
_schema_fields = (
    AccountRow.bootstrap,  # Conserva el esquema histórico de las cuentas existentes.
    CapacityLimiter.total_tokens,
    auth.TokenForm.grant_type,
    auth.TokenOutput.access_token,
    auth.TokenOutput.token_type,
    auth.TokenOutput.expires_in,
    customers.CreateCustomer.model_config,
    customers.UpdateStatus.model_config,
    customers.CustomerOutput.model_config,
    FieldError.field,
    FieldError.code,
    Pagination.total_items,
    Pagination.total_pages,
    Pagination.has_next,
    Pagination.has_previous,
    ResponseMeta.trace_id,
    ResponseMeta.timestamp,
    ResponseMeta.pagination,
    SuccessOutput.success,
    SuccessOutput.error,
    SuccessOutput.meta,
    ErrorOutput.success,
    ErrorOutput.data,
    ErrorOutput.error,
    ErrorOutput.meta,
    ErrorDetail.code,
    ErrorDetail.message,
    ErrorDetail.details,
    OAuthError.error,
    OAuthError.error_description,
    Status.ACTIVE,
    Status.BLOCKED,
)
