"""Detecta regresiones de planes del directorio con datos temporales en PostgreSQL."""

from collections.abc import Iterator
from typing import cast

from sqlalchemy import Connection, event
from sqlalchemy.engine.interfaces import ExecutionContext
from sqlalchemy.orm import Session

from backend.modules.customers.domain.customer import CustomerFilter, Status
from backend.modules.customers.infrastructure.repository import CustomerRepository
from backend.shared.database import engine


def nodes(plan: dict[str, object]) -> Iterator[dict[str, object]]:
    yield plan
    children = plan.get("Plans", [])
    if not isinstance(children, list):
        raise TypeError("El plan contiene una lista de nodos inválida.")
    for child in children:
        if not isinstance(child, dict):
            raise TypeError("El plan contiene un nodo inválido.")
        yield from nodes(child)


def verify_plan(
    connection: Connection,
    filters: CustomerFilter,
    required: str,
    budget: int,
    *,
    count: bool = False,
) -> None:
    statements: list[tuple[str, dict[str, object]]] = []
    with Session(connection) as session:

        def capture(
            _connection: Connection,
            _cursor: object,
            statement: str,
            parameters: object,
            _context: ExecutionContext,
            _executemany: bool,
        ) -> None:
            if not isinstance(parameters, dict):
                raise TypeError("La consulta debe usar parámetros con nombre.")
            statements.append((statement, parameters))

        event.listen(connection, "before_cursor_execute", capture)
        try:
            CustomerRepository(session).list(filters)
        finally:
            event.remove(connection, "before_cursor_execute", capture)

    if len(statements) != 2:
        raise ValueError("El directorio debe ejecutar dos consultas por página.")
    statement, parameters = statements[0 if count else 1]
    document = cast(
        list[dict[str, dict[str, object]]],
        connection.exec_driver_sql(
            "EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) " + statement,
            parameters,
        ).scalar_one(),
    )
    plan = document[0]["Plan"]
    if not any(node.get("Node Type") == required for node in nodes(plan)):
        raise ValueError(f"El plan del directorio debe usar {required}.")
    hits = int(str(plan.get("Local Hit Blocks", 0)))
    reads = int(str(plan.get("Local Read Blocks", 0)))
    blocks = hits + reads
    if blocks > budget:
        raise ValueError(
            f"El plan usó {blocks} bloques locales y el presupuesto es {budget}."
        )
    operation = "Conteo" if count else "Página"
    print(f"{operation} con {required}: {blocks} bloques locales de {budget}.")


def main() -> None:
    with (
        engine()
        .connect()
        .execution_options(
            isolation_level="AUTOCOMMIT",
            schema_translate_map={"customer_directory": "pg_temp"},
        ) as connection
    ):
        connection.exec_driver_sql(
            "CREATE TEMP TABLE customers (LIKE customer_directory.customers INCLUDING ALL)"
        )
        try:
            connection.exec_driver_sql(
                """
                INSERT INTO pg_temp.customers (id, name, email, status, created_at)
                SELECT gen_random_uuid(),
                    CASE WHEN mod(n, 5000) = 0 THEN 'Zafiro' ELSE 'Cliente' END || n,
                    'cliente' || n || '@example.test',
                    CASE WHEN mod(n, 20) = 0 THEN 'BLOCKED'
                         WHEN mod(n, 20) < 4 THEN 'PENDING' ELSE 'ACTIVE' END,
                    now() - n * interval '1 second'
                FROM generate_series(1, 50000) AS n
                """
            )
            connection.exec_driver_sql("VACUUM (ANALYZE) pg_temp.customers")
            verify_plan(
                connection, CustomerFilter(None, "", 801, 25), "Index Only Scan", 400
            )
            verify_plan(
                connection,
                CustomerFilter(Status.BLOCKED, "", 81, 25),
                "Index Only Scan",
                250,
            )
            verify_plan(
                connection, CustomerFilter(None, "zafiro", 1, 25), "BitmapOr", 250
            )
            verify_plan(
                connection,
                CustomerFilter(None, "", 1, 25),
                "Index Only Scan",
                90,
                count=True,
            )
            verify_plan(
                connection,
                CustomerFilter(Status.BLOCKED, "", 1, 25),
                "Index Only Scan",
                12,
                count=True,
            )
        finally:
            connection.exec_driver_sql("DROP TABLE pg_temp.customers")


if __name__ == "__main__":
    main()
