from datetime import UTC, datetime
from types import SimpleNamespace
from unittest.mock import create_autospec
from uuid import uuid4

import pytest
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from backend.modules.customers.application.commands import update_status
from backend.modules.customers.domain.customer import Customer, CustomerWriter, Status
from backend.modules.customers.infrastructure.repository import CustomerRepository
from backend.shared.errors import DuplicateEmail, MissingCustomer


def test_update_reports_a_missing_customer() -> None:
    writer = create_autospec(CustomerWriter, instance=True)
    writer.change_status.return_value = None
    customer_id = uuid4()
    with pytest.raises(MissingCustomer):
        update_status(writer, customer_id, Status.BLOCKED)
    writer.change_status.assert_called_once_with(customer_id, Status.BLOCKED)


@pytest.mark.parametrize(
    ("state", "constraint", "translated"),
    [
        ("23505", "uq_customers_email", True),
        ("23505", "customers_pkey", False),
        ("23502", "uq_customers_email", False),
    ],
)
def test_customer_insert_only_translates_email_constraint(
    state: str, constraint: str, translated: bool
) -> None:
    session = create_autospec(Session, instance=True)

    class DriverError(Exception):
        sqlstate = state
        diag = SimpleNamespace(constraint_name=constraint)

    failure = IntegrityError("insert", None, DriverError("test"))
    session.commit.side_effect = failure
    customer = Customer(
        uuid4(), "Cliente", "user@example.mx", Status.PENDING, datetime.now(UTC)
    )
    with pytest.raises(DuplicateEmail if translated else IntegrityError) as caught:
        CustomerRepository(session).add(customer)

    session.rollback.assert_called_once_with()
    if translated:
        assert caught.value.__cause__ is failure
    else:
        assert caught.value is failure


def test_customer_rejects_email_that_exceeds_limit_after_normalizing(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from pydantic import ValidationError

    from backend.modules.customers.presentation import http

    normalized = SimpleNamespace(normalized="z" * 255)
    monkeypatch.setattr(http, "validate_email", lambda *args, **kwargs: normalized)
    with pytest.raises(ValidationError, match="correo excede 254"):
        http.CreateCustomer(name="Cliente", email="user@example.mx")
