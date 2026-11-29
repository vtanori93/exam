from uuid import UUID

from backend.modules.customers.domain.customer import (
    Customer,
    CustomerFilter,
    CustomerPage,
    CustomerReader,
)
from backend.shared.errors import MissingCustomer


def list_customers(reader: CustomerReader, filters: CustomerFilter) -> CustomerPage:
    return reader.list(filters)


def get_customer(reader: CustomerReader, customer_id: UUID) -> Customer:
    customer = reader.get(customer_id)
    if customer is None:
        raise MissingCustomer
    return customer
