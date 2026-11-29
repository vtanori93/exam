from alembic import context
from sqlalchemy import create_engine, pool

from backend.modules.auth.infrastructure.repository import AccountRow
from backend.modules.customers.infrastructure.repository import CustomerRow
from backend.shared.settings import database_settings

metadata = AccountRow.metadata
assert metadata is CustomerRow.metadata
url = database_settings().database_url
schemas = {table.schema for table in metadata.tables.values()}


def include_name(name: str | None, type_: str, _parent_names: object) -> bool:
    return type_ != "schema" or name in schemas


if context.is_offline_mode():
    context.configure(
        url=url,
        target_metadata=metadata,
        literal_binds=True,
        transaction_per_migration=True,
    )
    with context.begin_transaction():
        context.run_migrations()
else:
    with create_engine(url, poolclass=pool.NullPool).connect() as connection:
        context.configure(
            connection=connection,
            target_metadata=metadata,
            include_schemas=True,
            include_name=include_name,
            transaction_per_migration=True,
        )
        with context.begin_transaction():
            context.run_migrations()
