import argparse
import sys
from uuid import uuid4

from pydantic import BaseModel, ValidationError
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session

from backend.composition import passwords
from backend.modules.auth.domain.account import (
    validate_bootstrap_password,
    validate_bootstrap_username,
)
from backend.modules.auth.infrastructure.repository import AccountRow
from backend.shared.database import engine


class BootstrapCredentials(BaseModel):
    username: str
    password: str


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
        username = validate_bootstrap_username(data.username)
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
