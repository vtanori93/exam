from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from email_validator import EmailNotValidError, validate_email
from fastapi import APIRouter, BackgroundTasks, Depends, Query, Request, Response
from pydantic import BaseModel, ConfigDict, Field, field_validator

from backend.composition import Customers, announce_customer_change, current_account
from backend.modules.customers.application.commands import (
    create_customer,
    update_status,
)
from backend.modules.customers.application.queries import get_customer, list_customers
from backend.modules.customers.domain.customer import (
    CustomerFilter,
    PageSize,
    Status,
)
from backend.shared.http import Pagination, SuccessOutput, metadata, responses

router = APIRouter(
    prefix="/customers", tags=["Clientes"], dependencies=[Depends(current_account)]
)


class CreateCustomer(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    name: str = Field(
        min_length=1, max_length=120, description="Nombre de 1 a 120 caracteres."
    )
    email: str = Field(
        max_length=254, description="Correo único, sin espacios exteriores."
    )

    @field_validator("email")
    @classmethod
    def normalize_email(_cls, value: str) -> str:
        try:
            normalized = validate_email(
                value.casefold(), check_deliverability=False
            ).normalized
        except EmailNotValidError as exc:
            raise ValueError("Ingresa un correo válido.") from exc
        normalized = normalized.casefold()
        if len(normalized) > 254:
            raise ValueError("El correo excede 254 caracteres.")
        return normalized


class UpdateStatus(BaseModel):
    model_config = ConfigDict(extra="forbid")
    status: Status


class CustomerOutput(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    name: str
    email: str
    status: Status
    created_at: datetime = Field(description="Fecha de registro en UTC.")


@router.post(
    "",
    status_code=201,
    response_model=SuccessOutput[CustomerOutput],
    summary="Registrar cliente",
    responses=responses(401, 409, 422),
)
def create(
    request: Request,
    payload: CreateCustomer,
    repository: Customers,
    tasks: BackgroundTasks,
) -> SuccessOutput[CustomerOutput]:
    customer = create_customer(repository, payload.name, payload.email)
    tasks.add_task(announce_customer_change)
    return SuccessOutput(
        data=CustomerOutput.model_validate(customer), meta=metadata(request)
    )


@router.get(
    "",
    response_model=SuccessOutput[list[CustomerOutput]],
    summary="Listar clientes",
    responses=responses(401, 422),
)
def listing(
    request: Request,
    repository: Customers,
    response: Response,
    status: Annotated[Status | None, Query(description="Filtra por estado.")] = None,
    search: Annotated[str, Query(max_length=254)] = "",
    page: Annotated[int, Query(ge=1, le=1000000)] = 1,
    page_size: Literal["25", "50", "75", "100"] = "25",
) -> SuccessOutput[list[CustomerOutput]]:
    sizes: dict[str, PageSize] = {"25": 25, "50": 50, "75": 75, "100": 100}
    result = list_customers(
        repository, CustomerFilter(status, search.strip(), page, sizes[page_size])
    )
    response.headers["X-Total-Count"] = str(result.total)
    size = sizes[page_size]
    pages = (result.total + size - 1) // size
    return SuccessOutput(
        data=[CustomerOutput.model_validate(item) for item in result.items],
        meta=metadata(
            request,
            Pagination(
                page=page,
                page_size=size,
                total_items=result.total,
                total_pages=pages,
                has_next=page < pages,
                has_previous=page > 1 and pages > 0,
            ),
        ),
    )


@router.get(
    "/{customer_id}",
    response_model=SuccessOutput[CustomerOutput],
    summary="Consultar cliente",
    responses=responses(401, 404, 422),
)
def detail(
    request: Request, customer_id: UUID, repository: Customers
) -> SuccessOutput[CustomerOutput]:
    customer = get_customer(repository, customer_id)
    return SuccessOutput(
        data=CustomerOutput.model_validate(customer), meta=metadata(request)
    )


@router.patch(
    "/{customer_id}/status",
    response_model=SuccessOutput[CustomerOutput],
    summary="Cambiar estado",
    responses=responses(401, 404, 422),
)
def status_change(
    request: Request,
    customer_id: UUID,
    payload: UpdateStatus,
    repository: Customers,
    tasks: BackgroundTasks,
) -> SuccessOutput[CustomerOutput]:
    customer = update_status(repository, customer_id, payload.status)
    tasks.add_task(announce_customer_change)
    return SuccessOutput(
        data=CustomerOutput.model_validate(customer), meta=metadata(request)
    )
