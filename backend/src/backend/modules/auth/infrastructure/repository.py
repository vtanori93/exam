from uuid import UUID

from sqlalchemy import String, select
from sqlalchemy.orm import Mapped, Session, mapped_column

from backend.modules.auth.domain.account import Account
from backend.shared.database import Base


class AccountRow(Base):
    __tablename__ = "accounts"
    __table_args__ = ({"schema": "auth"},)

    id: Mapped[UUID] = mapped_column(primary_key=True)
    username: Mapped[str] = mapped_column(String(64), unique=True)
    password_hash: Mapped[str] = mapped_column(String(255))
    active: Mapped[bool]
    bootstrap: Mapped[bool | None] = mapped_column(unique=True)

    def to_domain(self) -> Account:
        return Account(self.id, self.username, self.password_hash, self.active)


class AccountRepository:
    def __init__(self, session: Session) -> None:
        self.session = session

    def by_username(self, username: str) -> Account | None:
        row = self.session.scalar(
            select(AccountRow).where(AccountRow.username == username)
        )
        return row.to_domain() if row else None

    def by_id(self, user_id: UUID) -> Account | None:
        row = self.session.get(AccountRow, user_id)
        return row.to_domain() if row else None
