"""Agrega índices de orden, estado y búsqueda del directorio."""

import sqlalchemy as sa
from alembic import op

revision = "0002"
down_revision = "0001"

INDEXES = {
    "ix_customers_created_at_id": "USING btree (created_at DESC, id ASC)",
    "ix_customers_status_created_at_id": "USING btree (status, created_at DESC, id ASC)",
    "ix_customers_name_trgm": "USING gin (name public.gin_trgm_ops)",
    "ix_customers_email_trgm": "USING gin (email public.gin_trgm_ops)",
}


def upgrade() -> None:
    context = op.get_context()
    with context.autocommit_block():
        op.execute("SET lock_timeout = '5s'")
        op.execute("SET max_parallel_maintenance_workers = 0")
        try:
            op.execute("CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA public")
            for name, definition in INDEXES.items():
                if not context.as_sql:
                    valid = op.get_bind().scalar(
                        sa.text(
                            """SELECT i.indisvalid
                               FROM pg_index i
                               JOIN pg_class idx ON idx.oid = i.indexrelid
                               WHERE i.indrelid = 'customers'::regclass
                                 AND idx.relname = :name"""
                        ),
                        {"name": name},
                    )
                    if valid is True:
                        continue
                    if valid is False:
                        op.execute(f"DROP INDEX CONCURRENTLY {name}")
                op.execute(
                    f"CREATE INDEX CONCURRENTLY {name} ON customers {definition}"
                )
        finally:
            op.execute("RESET max_parallel_maintenance_workers")
            op.execute("RESET lock_timeout")


def downgrade() -> None:
    with op.get_context().autocommit_block():
        op.execute("SET lock_timeout = '5s'")
        try:
            for name in reversed(INDEXES):
                op.execute(f"DROP INDEX CONCURRENTLY IF EXISTS {name}")
        finally:
            op.execute("RESET lock_timeout")
