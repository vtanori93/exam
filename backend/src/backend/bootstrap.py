import argparse
import sys
from uuid import uuid4

from email_validator import EmailNotValidError, validate_email
from pydantic import BaseModel, ValidationError
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session

from backend.composition import passwords
from backend.modules.auth.domain.account import (
    normalize_username,
    validate_bootstrap_password,
)
from backend.modules.auth.infrastructure.repository import AccountRow
from backend.shared.database import engine


class BootstrapCredentials(BaseModel):
    username: str
    password: str


def validate_account_email(value: str) -> str:
    email = normalize_username(value)
    if len(email) > 64:
        raise ValueError("El correo no puede exceder 64 caracteres.")
    try:
        validate_email(email, check_deliverability=False)
    except EmailNotValidError as exc:
        raise ValueError("Ingresa un correo electrónico válido.") from exc
    return email


def configure_account(operation: str, username: str, password: str) -> None:
    with Session(engine()) as database, database.begin():
        if operation == "reset":
            statement = (
                select(AccountRow)
                .where(AccountRow.username == username)
                .with_for_update()
            )
            account = database.scalar(statement)
            if account is None:
                raise ValueError("La cuenta indicada no existe.")
            account.password_hash = passwords().hash(password)
            return
        database.add(
            AccountRow(
                id=uuid4(),
                username=username,
                password_hash=passwords().hash(password),
                active=True,
            )
        )


def main() -> int:
    parser = argparse.ArgumentParser(description="Administra cuentas del portal.")
    parser.add_argument("operation", choices=["create", "reset"])
    operation = parser.parse_args().operation
    try:
        data = BootstrapCredentials.model_validate_json(sys.stdin.read(), strict=True)
        username = (
            normalize_username(data.username)
            if operation == "reset"
            else validate_account_email(data.username)
        )
        validate_bootstrap_password(data.password)
        configure_account(operation, username, data.password)
    except ValidationError:
        print("Entrada de credenciales inválida.", file=sys.stderr)
        return 2
    except ValueError as exc:
        print(str(exc), file=sys.stderr)
        return 2
    except IntegrityError:
        print(
            "No se pudo crear la cuenta. Verifica que el usuario esté disponible.",
            file=sys.stderr,
        )
        return 2

    except SQLAlchemyError:
        print("No se pudo guardar la cuenta en PostgreSQL.", file=sys.stderr)
        return 2

    print("Cuenta creada." if operation == "create" else "Contraseña actualizada.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
