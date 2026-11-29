from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta
from threading import Barrier
from uuid import uuid4

import jwt
import pytest
from conftest import PASSWORD, USERNAME
from fastapi.testclient import TestClient
from sqlalchemy import select, text
from sqlalchemy.orm import Session

from backend.composition import tokens
from backend.main import app
from backend.modules.auth.infrastructure.repository import AccountRow
from backend.modules.auth.presentation.http import IdentityOutput, TokenOutput
from backend.modules.customers.application.commands import create_customer
from backend.modules.customers.domain.customer import Status
from backend.modules.customers.infrastructure.repository import CustomerRepository
from backend.modules.customers.presentation.http import CustomerOutput
from backend.shared.database import engine
from backend.shared.errors import DuplicateEmail
from backend.shared.http import ErrorOutput, OAuthError, SuccessOutput
from backend.shared.settings import settings

client = TestClient(app)
customer_list = SuccessOutput[list[CustomerOutput]]


def login() -> dict[str, str]:
    response = client.post(
        "/auth/token", data={"username": USERNAME.upper(), "password": PASSWORD}
    )
    assert response.status_code == 200
    token = TokenOutput.model_validate_json(response.content)
    assert token.model_fields_set == {"access_token", "token_type", "expires_in"}
    assert token.expires_in == 900
    assert token.token_type == "bearer"
    return {"Authorization": f"Bearer {token.access_token}"}


def test_create_filter_and_update(database: None) -> None:
    headers = login()
    response = client.post(
        "/customers",
        headers=headers,
        json={"name": " Ana Pérez ", "email": "  ANA@example.com "},
    )
    assert response.status_code == 201
    created = SuccessOutput[CustomerOutput].model_validate_json(response.content)
    assert created.meta.request_id == response.headers["x-request-id"]
    assert created.meta.pagination is None
    customer = created.data
    assert customer.status is Status.PENDING
    assert customer.name == "Ana Pérez"
    assert customer.email == "ana@example.com"
    path = f"/customers/{customer.id}"
    assert (
        SuccessOutput[CustomerOutput]
        .model_validate_json(client.get(path, headers=headers).content)
        .data
        == customer
    )
    changed = client.patch(path + "/status", headers=headers, json={"status": "ACTIVE"})
    assert changed.status_code == 200
    modified = SuccessOutput[CustomerOutput].model_validate_json(changed.content).data
    assert modified == customer.model_copy(update={"status": Status.ACTIVE})
    active = client.get("/customers?status=ACTIVE", headers=headers)
    pending = client.get("/customers?status=PENDING", headers=headers)
    assert modified in customer_list.model_validate_json(active.content).data
    assert modified not in customer_list.model_validate_json(pending.content).data


def test_customer_validation(database: None) -> None:
    headers = login()
    for email, expected in [
        ("inválido", 422),
        ("ALBA@example.com", 201),
        (" alba@Example.com ", 409),
    ]:
        result = client.post(
            "/customers", headers=headers, json={"name": "Alba", "email": email}
        )
        assert result.status_code == expected
        if expected == 409:
            error = ErrorOutput.model_validate_json(result.content)
            assert error.error.details[0].field == "email"
        if expected == 201:
            customer = (
                SuccessOutput[CustomerOutput].model_validate_json(result.content).data
            )
            path = f"/customers/{customer.id}/status"
            assert (
                client.patch(
                    path, json={"status": "PAUSED"}, headers=headers
                ).status_code
                == 422
            )
    assert client.get(f"/customers/{uuid4()}", headers=headers).status_code == 404
    assert client.get("/customers/invalid", headers=headers).status_code == 422
    assert client.get("/customers?status=UNKNOWN", headers=headers).status_code == 422


def test_concurrent_email_constraint(database: None) -> None:
    rendezvous = Barrier(2)

    class SimultaneousRepository(CustomerRepository):
        def exists(self, email: str) -> bool:
            result = super().exists(email)
            rendezvous.wait(timeout=8)
            return result

    def create() -> bool:
        with Session(engine()) as session:
            try:
                create_customer(
                    SimultaneousRepository(session), "Eva", "race@example.com"
                )
            except DuplicateEmail:
                return False
            return True

    with ThreadPoolExecutor(max_workers=2) as pool:
        attempts = [pool.submit(create) for _ in range(2)]
        assert sorted(attempt.result(timeout=12) for attempt in attempts) == [
            False,
            True,
        ]


def test_identity_and_generic_credentials(database: None) -> None:
    unauthorized = client.get("/customers")
    assert unauthorized.status_code == 401
    assert unauthorized.headers["WWW-Authenticate"] == "Bearer"
    invalid = [
        client.post(
            "/auth/token", data={"username": user, "password": "synthetic-invalid"}
        )
        for user in [USERNAME, "synthetic-nonexistent"]
    ]
    assert invalid[0].status_code == invalid[1].status_code == 400
    first = OAuthError.model_validate_json(invalid[0].content)
    assert first.error == "invalid_grant"
    assert first == OAuthError.model_validate_json(invalid[1].content)
    response = client.get("/auth/me", headers=login())
    assert (
        SuccessOutput[IdentityOutput]
        .model_validate_json(response.content)
        .data.username
        == USERNAME
    )


@pytest.mark.parametrize(
    "variant", ["signature", "expired", "issuer", "audience", "missing"]
)
def test_invalid_token(database: None, variant: str) -> None:
    with Session(engine()) as session:
        account = session.scalar(
            select(AccountRow).where(AccountRow.username == USERNAME)
        )
        assert account is not None
        user_id = account.id
    now = datetime.now(UTC)
    claims: dict[str, object] = {
        "sub": str(user_id),
        "iat": now - timedelta(minutes=2),
        "exp": now + timedelta(minutes=2),
        "iss": tokens().issuer,
        "aud": tokens().audience,
    }
    key = settings().BACKEND_JWT_SECRET.get_secret_value()
    match variant:
        case "signature":
            key += "synthetic-altered"
        case "expired":
            claims["exp"] = now - timedelta(seconds=10)
        case "issuer":
            claims["iss"] = "invalid"
        case "audience":
            claims["aud"] = "invalid"
        case "missing":
            del claims["iat"]
    token = jwt.encode(claims, key, algorithm="HS256")
    assert (
        client.get(
            "/customers", headers={"Authorization": f"Bearer {token}"}
        ).status_code
        == 401
    )


def test_inactive_account(database: None) -> None:
    with Session(engine()) as session:
        account = AccountRow(
            id=uuid4(),
            username="synthetic-inactive",
            password_hash="synthetic-placeholder",
            active=False,
        )
        token = tokens().issue(account.id)
        session.add(account)
        session.commit()
    assert (
        client.get("/auth/me", headers={"Authorization": f"Bearer {token}"}).status_code
        == 401
    )


def test_login_quota_is_atomic_for_normalized_username(database: None) -> None:
    username = f"synthetic-quota-{uuid4()}"
    attempts = [username.upper() if index % 2 else username for index in range(16)]

    def attempt(name: str) -> tuple[int, str | None]:
        response = client.post(
            "/auth/token", data={"username": name, "password": "synthetic-invalid"}
        )
        return response.status_code, response.headers.get("Retry-After")

    workers = min(
        8, settings().BACKEND_LOGIN_CONCURRENCY, settings().BACKEND_HTTP_CONCURRENCY
    )
    with ThreadPoolExecutor(max_workers=workers) as pool:
        results = list(pool.map(attempt, attempts))

    assert results.count((400, None)) == 12
    assert results.count((429, "60")) == 4
    assert attempt(f"synthetic-quota-{uuid4()}") == (400, None)


def test_list_paginates_and_searches_in_postgres(database: None) -> None:
    with Session(engine()) as session:
        repository = CustomerRepository(session)
        for index in range(26):
            create_customer(
                repository, f"Prueba de página {index}", f"pagina-{index}@example.com"
            )

    headers = login()
    first = client.get(
        "/customers?search=Prueba%20de%20página&page_size=25", headers=headers
    )
    second = client.get(
        "/customers?search=Prueba%20de%20página&page_size=25&page=2", headers=headers
    )
    assert first.status_code == second.status_code == 200
    assert first.headers["x-total-count"] == second.headers["x-total-count"] == "26"
    listing = customer_list.model_validate_json(first.content)
    assert listing.meta.pagination is not None
    assert listing.meta.pagination.model_dump() == {
        "page": 1,
        "page_size": 25,
        "total_items": 26,
        "total_pages": 2,
        "has_next": True,
        "has_previous": False,
    }
    first_items = listing.data
    second_items = customer_list.model_validate_json(second.content).data
    assert len(first_items) == 25 and len(second_items) == 1
    assert second_items[0].id not in {item.id for item in first_items}
    for size in (50, 75, 100):
        response = client.get(
            f"/customers?search=Prueba%20de%20página&page_size={size}", headers=headers
        )
        assert response.status_code == 200
        assert len(customer_list.model_validate_json(response.content).data) == 26
    assert client.get("/customers?page_size=20", headers=headers).status_code == 422


def test_directory_indexes_are_valid(database: None) -> None:
    with engine().connect() as connection:
        indexes = set(
            connection.scalars(
                text(
                    """SELECT idx.relname
                       FROM pg_index i JOIN pg_class idx ON idx.oid = i.indexrelid
                       WHERE i.indrelid = 'customer_directory.customers'::regclass
                         AND i.indisvalid"""
                )
            )
        )
    assert {
        "uq_customers_email",
        "ix_customers_created_at_id",
        "ix_customers_status_created_at_id",
        "ix_customers_status_count",
        "ix_customers_name_trgm",
        "ix_customers_email_trgm",
    }.issubset(indexes)
