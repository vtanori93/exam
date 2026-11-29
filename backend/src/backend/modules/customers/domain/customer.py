from dataclasses import dataclass
from datetime import datetime
from enum import StrEnum
from typing import Literal, Protocol
from uuid import UUID


class Status(StrEnum):
    ACTIVE = "ACTIVE"
    PENDING = "PENDING"
    BLOCKED = "BLOCKED"


@dataclass(frozen=True)
class Customer:
    id: UUID
    name: str
    email: str
    status: Status
    created_at: datetime


PageSize = Literal[25, 50, 75, 100]


@dataclass(frozen=True)
class CustomerFilter:
    status: Status | None
    search: str
    page: int
    page_size: PageSize


@dataclass(frozen=True)
class CustomerPage:
    items: list[Customer]
    total: int


class CustomerReader(Protocol):
    def list(self, filters: CustomerFilter) -> CustomerPage: ...
    def get(self, customer_id: UUID) -> Customer | None: ...


class CustomerWriter(Protocol):
    def exists(self, email: str) -> bool: ...
    def add(self, customer: Customer) -> Customer: ...
    def change_status(self, customer_id: UUID, status: Status) -> Customer | None: ...
