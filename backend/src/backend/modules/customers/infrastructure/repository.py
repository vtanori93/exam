from datetime import UTC, datetime
from uuid import UUID

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    Index,
    String,
    UniqueConstraint,
    func,
    or_,
    select,
    update,
)
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Mapped, Session, mapped_column

from backend.modules.customers.domain.customer import (
    Customer,
    CustomerFilter,
    CustomerPage,
    Status,
)
from backend.shared.database import Base
from backend.shared.errors import DuplicateEmail


class CustomerRow(Base):
    __tablename__ = "customers"

    id: Mapped[UUID] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(120))
    email: Mapped[str] = mapped_column(String(254))
    status: Mapped[str] = mapped_column(String(7))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))

    __table_args__ = (
        UniqueConstraint("email", name="uq_customers_email"),
        CheckConstraint(
            "status IN ('ACTIVE', 'PENDING', 'BLOCKED')", name="ck_customer_status"
        ),
        Index("ix_customers_created_at_id", created_at.desc(), id.asc()),
        Index("ix_customers_status_created_at_id", status, created_at.desc(), id.asc()),
        Index(
            "ix_customers_name_trgm",
            "name",
            postgresql_using="gin",
            postgresql_ops={"name": "public.gin_trgm_ops"},
        ),
        Index(
            "ix_customers_email_trgm",
            "email",
            postgresql_using="gin",
            postgresql_ops={"email": "public.gin_trgm_ops"},
        ),
        Index("ix_customers_status_count", status),
        {"schema": "customer_directory"},
    )

    def to_domain(self) -> Customer:
        return Customer(
            self.id,
            self.name,
            self.email,
            Status(self.status),
            self.created_at.astimezone(UTC),
        )


class CustomerRepository:
    def __init__(self, session: Session) -> None:
        self.session = session

    def list(self, filters: CustomerFilter) -> CustomerPage:
        query = select(CustomerRow)
        if filters.status is not None:
            query = query.where(CustomerRow.status == filters.status)
        if filters.search:
            term = filters.search
            query = query.where(
                or_(
                    CustomerRow.name.icontains(term, autoescape=True),
                    CustomerRow.email.icontains(term, autoescape=True),
                )
            )
        total = self.session.scalar(select(func.count()).select_from(query.subquery()))
        order = (CustomerRow.created_at.desc(), CustomerRow.id.asc())
        page_ids = (
            query.with_only_columns(CustomerRow.id)
            .order_by(*order)
            .offset((filters.page - 1) * filters.page_size)
            .limit(filters.page_size)
            .subquery()
        )
        rows = self.session.scalars(
            select(CustomerRow)
            .join(page_ids, CustomerRow.id == page_ids.c.id)
            .order_by(*order)
        )
        return CustomerPage([row.to_domain() for row in rows], total or 0)

    def get(self, customer_id: UUID) -> Customer | None:
        row = self.session.get(CustomerRow, customer_id)
        return row.to_domain() if row is not None else None

    def exists(self, email: str) -> bool:
        return (
            self.session.scalar(
                select(CustomerRow.id).where(CustomerRow.email == email)
            )
            is not None
        )

    def add(self, customer: Customer) -> Customer:
        self.session.add(
            CustomerRow(
                id=customer.id,
                name=customer.name,
                email=customer.email,
                status=customer.status,
                created_at=customer.created_at,
            )
        )
        try:
            self.session.commit()
        except IntegrityError as exc:
            self.session.rollback()
            constraint = getattr(
                getattr(exc.orig, "diag", None), "constraint_name", None
            )
            if (
                getattr(exc.orig, "sqlstate", None) == "23505"
                and constraint == "uq_customers_email"
            ):
                raise DuplicateEmail from exc
            raise
        return customer

    def change_status(self, customer_id: UUID, status: Status) -> Customer | None:
        statement = (
            update(CustomerRow)
            .where(CustomerRow.id == customer_id)
            .values(status=status)
            .returning(CustomerRow)
        )
        row = self.session.scalars(statement).one_or_none()
        customer = row.to_domain() if row is not None else None
        self.session.commit()
        return customer
