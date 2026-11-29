"""Mueve las tablas a los esquemas de autenticación y clientes."""

from alembic import op

revision = "0003"
down_revision = "0002"


def upgrade() -> None:
    op.execute("SET LOCAL lock_timeout = '5s'")
    op.execute("CREATE SCHEMA auth")
    op.execute("CREATE SCHEMA customer_directory")
    op.execute("ALTER TABLE public.accounts SET SCHEMA auth")
    op.execute("ALTER TABLE public.customers SET SCHEMA customer_directory")


def downgrade() -> None:
    op.execute("SET LOCAL lock_timeout = '5s'")
    op.execute("ALTER TABLE customer_directory.customers SET SCHEMA public")
    op.execute("ALTER TABLE auth.accounts SET SCHEMA public")
    op.execute("DROP SCHEMA customer_directory")
    op.execute("DROP SCHEMA auth")
