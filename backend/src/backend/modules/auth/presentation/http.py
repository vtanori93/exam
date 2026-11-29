from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Form, Request
from pydantic import BaseModel, Field

from backend.composition import (
    Accounts,
    current_account,
    login_throttle,
    passwords,
    tokens,
)
from backend.modules.auth.application.commands import authenticate
from backend.modules.auth.domain.account import TOKEN_SECONDS, Account
from backend.shared.http import SuccessOutput, metadata, responses

router = APIRouter(prefix="/auth", tags=["Autenticación"])


class TokenForm(BaseModel):
    username: str = Field(
        min_length=1, max_length=128, description="Nombre de usuario de la cuenta."
    )
    password: str = Field(
        min_length=1,
        max_length=128,
        description="Contraseña de la cuenta.",
        json_schema_extra={"format": "password"},
    )
    grant_type: Literal["password"] = Field(
        default="password", description="Flujo de credenciales de usuario."
    )


class TokenOutput(BaseModel):
    access_token: str
    token_type: Literal["bearer"] = "bearer"
    expires_in: int = TOKEN_SECONDS


class IdentityOutput(BaseModel):
    id: UUID
    username: str


@router.post(
    "/token",
    summary="Obtener token de acceso",
    responses=responses(400, 429, oauth=True),
)
def issue(form: Annotated[TokenForm, Form()], accounts: Accounts) -> TokenOutput:
    return TokenOutput(
        access_token=authenticate(
            accounts,
            passwords(),
            tokens(),
            login_throttle(),
            form.username,
            form.password,
        )
    )


@router.get("/me", summary="Consultar identidad", responses=responses(401))
def me(
    request: Request, account: Annotated[Account, Depends(current_account)]
) -> SuccessOutput[IdentityOutput]:
    return SuccessOutput(
        data=IdentityOutput(id=account.id, username=account.username),
        meta=metadata(request),
    )
