import pytest
from alembic import command
from alembic.config import Config
from sqlalchemy import Engine, text
from sqlalchemy.exc import IntegrityError


def test_moves_existing_rows_and_indexes_and_can_downgrade(
    postgres_database: Engine,
) -> None:
    config = Config("alembic.ini")
    command.upgrade(config, "0002")
    with postgres_database.begin() as connection:
        connection.exec_driver_sql(
            """
            INSERT INTO public.accounts (id, username, password_hash, active)
            VALUES (gen_random_uuid(), 'synthetic-account', 'synthetic-hash', true)
            """
        )
        connection.exec_driver_sql(
            """
            INSERT INTO public.customers (id, name, email, status, created_at)
            SELECT gen_random_uuid(), 'Cliente de prueba',
                n || '@example.test', 'PENDING', now()
            FROM generate_series(1, 2) n
            """
        )
        before = connection.execute(
            text("SELECT * FROM public.customers ORDER BY email")
        ).all()
        account = connection.execute(text("SELECT * FROM public.accounts")).one()
        order_index = connection.scalar(
            text("SELECT 'public.ix_customers_created_at_id'::regclass::oid")
        )

    command.upgrade(config, "0003")
    with (
        postgres_database.connect().execution_options(
            isolation_level="AUTOCOMMIT"
        ) as connection,
        pytest.raises(IntegrityError),
    ):
        connection.exec_driver_sql(
            """
            CREATE UNIQUE INDEX CONCURRENTLY ix_customers_status_count
            ON customer_directory.customers (status)
            """
        )

    command.upgrade(config, "head")
    with postgres_database.connect() as connection:
        assert connection.execute(text("SELECT * FROM auth.accounts")).one() == account
        assert (
            connection.execute(
                text("SELECT * FROM customer_directory.customers ORDER BY email")
            ).all()
            == before
        )
        assert (
            connection.scalar(
                text(
                    "SELECT 'customer_directory.ix_customers_created_at_id'::regclass::oid"
                )
            )
            == order_index
        )
        assert connection.scalar(
            text(
                "SELECT indisvalid AND NOT indisunique FROM pg_index "
                "WHERE indexrelid = 'customer_directory.ix_customers_status_count'::regclass"
            )
        )
        assert connection.scalar(
            text("SELECT to_regclass('customer_directory.uq_customers_email')")
        )
        assert connection.scalar(text("SELECT to_regclass('public.customers')")) is None

    command.downgrade(config, "0002")
    with postgres_database.connect() as connection:
        assert (
            connection.execute(text("SELECT * FROM public.accounts")).one() == account
        )
        assert (
            connection.execute(
                text("SELECT * FROM public.customers ORDER BY email")
            ).all()
            == before
        )
        assert (
            connection.scalar(
                text("SELECT 'public.ix_customers_created_at_id'::regclass::oid")
            )
            == order_index
        )
        assert (
            connection.scalar(
                text("SELECT to_regclass('public.ix_customers_status_count')")
            )
            is None
        )
    command.upgrade(config, "head")
    command.check(config)
