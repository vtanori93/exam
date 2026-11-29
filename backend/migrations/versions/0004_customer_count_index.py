"""Agrega un índice compacto para el conteo de clientes."""

import sqlalchemy as sa
from alembic import op

revision = "0004"
down_revision = "0003"

INDEX = "ix_customers_status_count"


def upgrade() -> None:
    context = op.get_context()
    with context.autocommit_block():
        op.execute("SET lock_timeout = '5s'")
        op.execute("SET max_parallel_maintenance_workers = 0")
        try:
            if not context.as_sql:
                valid = op.get_bind().scalar(
                    sa.text(
                        "SELECT indisvalid FROM pg_index "
                        "WHERE indexrelid = to_regclass('customer_directory.ix_customers_status_count') "
                        "AND indrelid = 'customer_directory.customers'::regclass"
                    )
                )
                if valid is True:
                    return
                if valid is False:
                    op.drop_index(
                        INDEX, schema="customer_directory", postgresql_concurrently=True
                    )
            op.create_index(
                INDEX,
                "customers",
                ["status"],
                schema="customer_directory",
                postgresql_concurrently=True,
            )
        finally:
            op.execute("RESET max_parallel_maintenance_workers")
            op.execute("RESET lock_timeout")


def downgrade() -> None:
    with op.get_context().autocommit_block():
        op.execute("SET lock_timeout = '5s'")
        try:
            op.drop_index(
                INDEX,
                schema="customer_directory",
                postgresql_concurrently=True,
                if_exists=True,
            )
        finally:
            op.execute("RESET lock_timeout")
