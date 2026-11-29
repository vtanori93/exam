from datetime import UTC, datetime
from uuid import UUID, uuid4

from backend.modules.customers.domain.customer import Customer, CustomerWriter, Status
from backend.shared.errors import DuplicateEmail, MissingCustomer


def create_customer(writer: CustomerWriter, name: str, email: str) -> Customer:
    if writer.exists(email):
        raise DuplicateEmail
    return writer.add(Customer(uuid4(), name, email, Status.PENDING, datetime.now(UTC)))


def update_status(
    writer: CustomerWriter, customer_id: UUID, status: Status
) -> Customer:
    customer = writer.change_status(customer_id, status)
    if customer is None:
        raise MissingCustomer
    return customer
