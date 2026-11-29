# Backend

<!-- locale: es-MX -->

FastAPI publica el OpenAPI canónico en `/openapi.json` y Swagger en `/docs`. La [entrada](src/backend/main.py) registra routers, middleware, handlers y telemetría. [Composición](src/backend/composition.py) configura conexiones y conecta sesiones SQLAlchemy, repositorios, JWT, Argon2id y Redis. [Compose](../compose.yaml) inyecta la configuración y [Dockerfile](Dockerfile) sirve localmente los recursos Swagger. Las versiones exactas están en [pyproject.toml](pyproject.toml) y [uv.lock](uv.lock).

## Módulos y dependencias

[Clientes](src/backend/modules/customers/) y [autenticación](src/backend/modules/auth/) usan las capas `domain`, `application`, `infrastructure` y `presentation`. El dominio declara entidades y puertos. Aplicación decide cómo ejecutarlos. La presentación valida y traduce HTTP, y composición inyecta adaptadores concretos.

```mermaid
flowchart LR
  Composition["composición"]
  Presentation["presentation · HTTP"]
  Application["application · commands / queries"]
  Domain["domain · entidades y puertos"]
  Infrastructure["infrastructure · adaptadores"]
  Composition --> Infrastructure
  Composition --> Application
  Presentation --> Application
  Application --> Domain
  Infrastructure --> Domain
```

- **Consulta.** El [router](src/backend/modules/customers/presentation/http.py) valida el filtro y llama a [`list_customers`](src/backend/modules/customers/application/queries.py). La consulta depende de `CustomerReader` y [el repositorio](src/backend/modules/customers/infrastructure/repository.py) ejecuta SQLAlchemy.
- **Comando.** El router valida un alta, [`create_customer`](src/backend/modules/customers/application/commands.py) genera la entidad inicial y el adaptador `CustomerWriter` confirma la escritura. El HTTP 201 entrega el recurso y programa un aviso de invalidación en [Redis Pub/Sub](src/backend/modules/customers/infrastructure/events.py). Lecturas y escrituras comparten PostgreSQL.
- **SOLID.** Los puertos separan lectura y escritura, y los casos de uso dependen de contratos del [dominio](src/backend/modules/customers/domain/customer.py). [Autenticación](src/backend/modules/auth/application/commands.py) coordina la cuota, búsqueda, verificación y emisión mediante puertos. Los adaptadores de [seguridad](src/backend/modules/auth/infrastructure/security.py) y [persistencia](src/backend/modules/auth/infrastructure/repository.py) implementan responsabilidades separadas.

## Modelo y persistencia

`Customer` contiene `id`, `name`, `email`, `status` y `created_at`. El servidor genera UUID y fecha UTC. El alta inicia en `PENDING`. Se admiten cambios entre `ACTIVE`, `PENDING` y `BLOCKED` y la actualización conserva `created_at`.

La entrada recorta el nombre, que admite 1 a 120 caracteres. Recorta y aplica `casefold` al correo, lo normaliza con `email-validator` sin consultar DNS y comprueba el límite de 254 caracteres. El caso de uso hace una consulta previa de correo y PostgreSQL arbitra la concurrencia con `uq_customers_email`. El repositorio usa transacciones y expresiones SQLAlchemy parametrizadas. Únicamente `23505` con esa restricción se traduce a conflicto de correo. [Alembic](migrations/) versiona el esquema y el [test concurrente](tests/test_api.py) cubre la colisión de altas.

## Seguridad y contrato HTTP vigente

[`POST /auth/token`](src/backend/modules/auth/presentation/http.py) utiliza Argon2id y emite JWT HS256 con vigencia de 900 segundos. Las rutas protegidas validan firma, algoritmo, `sub`, `iat`, `exp`, `iss`, `aud` y cuenta activa. Redis limita los intentos de acceso. El acceso directo a FastAPI aplica la misma autorización. [Bootstrap](src/backend/bootstrap.py) crea cuentas por separado y permite cambiar su contraseña. Consulta [el arranque](../README.md#primer-arranque) y [arquitectura](../docs/architecture.md).

| Método y ruta | Autenticación | Entrada | Respuesta | Errores relevantes |
| --- | --- | --- | --- | --- |
| POST `/auth/token` | Pública con cuota | Formulario `username`, `password`, `grant_type=password` opcional | 200 con `access_token`, `token_type`, `expires_in` | 400, 429, 503 |
| GET `/auth/me` | Bearer | Sin cuerpo | 200 con `id` y `username` | 401 |
| POST `/customers` | Bearer | JSON `name`, `email` | 201 con cliente directo | 401, 409, 422 |
| GET `/customers` | Bearer | `status`, `search`, `page` y `page_size` opcionales | 200 con arreglo en `data` y datos de página en `meta.pagination` | 401, 422 |
| GET `/customers/{customer_id}` | Bearer | UUID de ruta | 200 con cliente directo | 401, 404, 422 |
| PATCH `/customers/{customer_id}/status` | Bearer | UUID de ruta y JSON `status` | 200 con cliente actualizado | 401, 404, 422 |
| GET `/health` | Pública | Sin cuerpo | 200 con `{"status":"ok"}` al comprobar PostgreSQL y Redis | 503 |
| GET `/openapi.json` y `/docs` | Pública | Sin cuerpo | Documento OpenAPI y explorador HTML, respectivamente | Según protocolo |
| WebSocket `/internal/customers/events` | Bearer | Upgrade HTTP | Avisos `customers.changed` | Rechazo de autorización o cierre del canal |

Los [modelos compartidos](src/backend/shared/http.py) documentan la envoltura y los errores en OpenAPI. El 401 incluye `WWW-Authenticate: Bearer`. El 429 incluye `Retry-After`. Los handlers preservan los estados HTTP y responden con mensajes seguros. El folio `X-Request-Id` coincide con `meta.request_id` en la envoltura y permite localizar la solicitud en los registros.

### Contrato de negocio

Los recursos de negocio usan `success`, `data`, `error` y `meta`. El BFF reenvía la envoltura y los encabezados de correlación, autenticación y cuota.

Ejemplo sintético de un listado paginado. En éxito individual, `data` es un objeto y `pagination` es `null`. En error, `success` es `false`, `data` es `null` y `error` contiene `code`, `message` y `details`. Los detalles de campo incluyen `field`, `code` y `message`.

```json
{
  "success": true,
  "data": [
    {
      "id": "018f3c91-b055-7a88-8ba1-2cb4d78dcb23",
      "name": "Alex Rivera",
      "email": "alex@example.com",
      "status": "PENDING",
      "created_at": "2026-01-01T00:00:00Z"
    }
  ],
  "error": null,
  "meta": {
    "request_id": "synthetic-request-id",
    "trace_id": null,
    "timestamp": "2026-01-01T00:00:01Z",
    "pagination": {
      "page": 1,
      "page_size": 25,
      "total_items": 1,
      "total_pages": 1,
      "has_next": false,
      "has_previous": false
    }
  }
}
```

OAuth2 conserva el payload de token. Los rechazos OAuth2 usan `error` y `error_description`, con estado 400 para `invalid_grant`. OpenAPI conserva su raíz y `/health` su objeto explícito. El 204 de telemetría del BFF va sin cuerpo. Archivos, recursos Swagger, streaming, WebSockets y acciones nativas de SvelteKit conservan sus protocolos.

## Consultas, paginación e índices

El [repositorio actual](src/backend/modules/customers/infrastructure/repository.py) filtra por estado y busca nombre o correo en PostgreSQL. Ordena por `created_at DESC, id ASC` y aplica límite y desplazamiento. `page` empieza en 1 y `page_size` acepta 25, 50, 75 o 100, con predeterminado 25. El total exacto se publica en `meta.pagination.total_items`. En la página se eligen los UUID en el orden solicitado y se recuperan las filas completas de esos UUID. El conteo y la página son consultas separadas bajo `READ COMMITTED` y pueden observar cambios concurrentes.

Las tablas se ubican en `auth.accounts` y `customer_directory.customers` a partir de la revisión `0003`. Las consultas de los adaptadores usan nombres calificados. Los nombres implícitos de PostgreSQL se indican como tales.

| Índice real declarado o implícito | Migración | Tipo y columnas o predicado | Consulta beneficiada | Evidencia |
| --- | --- | --- | --- | --- |
| PK de `customers` | [0001](migrations/versions/0001_initial.py) | B-tree único implícito, `id` | Detalle y cambio de estado por UUID | Esquema inspeccionado; sin plan medido. |
| `uq_customers_email` | [0001](migrations/versions/0001_initial.py) | B-tree único, `email` normalizado | Búsqueda exacta y arbitraje de altas concurrentes | Restricción inspeccionada; prueba concurrente registrada. |
| PK de `accounts` | [0001](migrations/versions/0001_initial.py) | B-tree único implícito, `id` | Identidad de JWT | Esquema inspeccionado; sin plan medido. |
| Unicidad de usuario y marca de bootstrap | [0001](migrations/versions/0001_initial.py) | Dos B-tree únicos implícitos, `username` y `bootstrap`, respectivamente | Login por usuario y restricción histórica de la cuenta inicial | Esquema inspeccionado; sin plan medido. |
| `ix_customers_created_at_id` | [0002](migrations/versions/0002_customer_directory_indexes.py) | B-tree, `created_at DESC, id ASC` | Orden y selección de UUID de la página | `Index Only Scan` para elegir UUID en la prueba. |
| `ix_customers_status_created_at_id` | [0002](migrations/versions/0002_customer_directory_indexes.py) | B-tree, `status, created_at DESC, id ASC` | Orden, conteo y paginación con estado | `Index Only Scan` en página profunda y conteo de bloqueados. |
| `ix_customers_name_trgm` y `ix_customers_email_trgm` | [0002](migrations/versions/0002_customer_directory_indexes.py) | GIN con `pg_trgm` en nombre y correo | Búsqueda por fragmentos con `ILIKE` | PostgreSQL combinó ambos índices con `BitmapOr`. |
| `ix_customers_status_count` | [0004](migrations/versions/0004_customer_count_index.py) | B-tree deduplicado, `status` | Conteo exacto total y por estado | `Index Only Scan` sobre el índice compacto en la prueba. |

### Medición del directorio

La prueba se ejecutó con PostgreSQL 16.16 en un proyecto Compose aislado. Usó 500 000 clientes sintéticos, UUID y fechas con orden independiente, correos únicos y una distribución de estados de 80 % activos, 15 % pendientes y 5 % bloqueados. El tamaño de página fue 25. Las cifras son medianas de cinco ejecuciones después de una de calentamiento, con `VACUUM (ANALYZE)` antes de cada etapa y `EXPLAIN (ANALYZE, BUFFERS, WAL)`. Los bloques compartidos son lecturas más aciertos de búfer de la última ejecución. La medición excluye latencia HTTP.

| Consulta | Antes (ms) | Después (ms) | Bloques antes → después |
| --- | ---: | ---: | ---: |
| Primera página | 25.449 | 0.279 | 8 285 → 110 |
| Página sin filtro con desplazamiento 100 000 | 79.587 | 9.807 | 8 285 → 602 |
| Página de bloqueados con desplazamiento 10 000 | 20.265 | 1.492 | 8 285 → 171 |
| Conteo de bloqueados | 17.023 | 3.012 | 8 197 → 155 |
| Página con fragmento selectivo `zafiro` | 123.737 | 3.089 | 8 285 → 987 |
| Conteo con `zafiro` | 123.655 | 2.926 | 8 197 → 881 |
| Conteo con estado y `zafiro` | 22.601 | 2.817 | 8 197 → 881 |
| Conteo sin filtros | 22.194 | 22.743 | 8 197 → 8 217 |
| Conteo con fragmento frecuente `cliente` | 62.969 | 63.932 | 8 197 → 8 217 |
| Conteo con fragmento corto `za` | 118.071 | 117.879 | 8 197 → 8 217 |

Los cuatro índices añadieron 123.6 MiB en el conjunto de prueba. En lotes revertidos, 1 000 altas pasaron de 9.976 a 18.433 ms y de 282 822 a 1 361 602 bytes de WAL. Los cambios de estado de 200 filas pasaron de 7.088 a 8.430 ms y de 83 529 a 395 879 bytes de WAL. Los índices compuestos reducen las lecturas de paginación sin agregar columnas de cobertura. Los GIN aceleran búsquedas selectivas y agregan costo de mantenimiento. Los conteos sin filtro o con patrones poco selectivos conservan un recorrido secuencial en esta medición. La elección de UUID antes de leer filas reduce el acceso a la tabla, aunque el desplazamiento todavía requiere recorrer las entradas previas.

La migración instala `pg_trgm` en `public` y crea los índices de uno en uno con `CREATE INDEX CONCURRENTLY`. Limita a cinco segundos la espera de bloqueos y deshabilita los procesos auxiliares de construcción para reducir la presión sobre la instancia. Un reintento recrea índices inválidos de esta revisión y reutiliza los índices válidos. La reversión retira los cuatro índices y conserva la extensión. La construcción concurrente consume CPU, E/S y espacio temporal. [Construcción concurrente en PostgreSQL](https://www.postgresql.org/docs/16/sql-createindex.html) · [Índices de trigramas](https://www.postgresql.org/docs/16/pgtrgm.html)

### Esquemas y actualización

La revisión [0003](migrations/versions/0003_module_schemas.py) mueve las tablas de `public` con `ALTER TABLE … SET SCHEMA`. PostgreSQL mueve sus índices y restricciones junto con cada tabla. La prueba de migración registra filas sintéticas en `0002`, verifica sus datos y el OID del índice de orden después del traslado y comprueba la vuelta a `0002`. La extensión `pg_trgm` se conserva en `public`. [ALTER TABLE de PostgreSQL](https://www.postgresql.org/docs/16/sql-altertable.html)

La transición requiere bloqueos exclusivos breves sobre ambas tablas. La revisión espera hasta cinco segundos por bloqueo y revierte todos sus cambios si falla. Coordina el reinicio del backend con la migración porque las versiones anterior y nueva consultan ubicaciones distintas. Con la configuración predeterminada, `make up` aplica las revisiones antes de iniciar el backend nuevo. La reversión a `0002` elimina de forma concurrente el índice de conteo, devuelve ambas tablas a `public` y retira los esquemas cuando están vacíos.

### Medición del índice de conteo

Se compararon los índices de `0002` con los mismos índices más el B-tree de `0004` en PostgreSQL 16.16 aislado. Se cargaron 500 000 clientes sintéticos con la distribución de estados 80/15/5, fechas ordenables y UUID aleatorios. Se usó `VACUUM (ANALYZE)` antes de cada etapa y se tomaron medianas de cinco ejecuciones tras una de calentamiento con `EXPLAIN (ANALYZE, BUFFERS, WAL)`.

| Consulta | Antes (ms) | Después (ms) | Bloques compartidos antes → después |
| --- | ---: | ---: | ---: |
| Conteo de todos los clientes | 21.377 | 18.392 | 7 134 → 428 |
| Conteo de clientes activos | 25.266 | 15.362 | 7 134 → 344 |
| Conteo de clientes bloqueados | 2.981 | 2.213 | 155 → 26 |
| Página de bloqueados con desplazamiento 10 000 | 1.375 | 1.434 | 171 → 171 |

El B-tree nuevo ocupó 3.38 MiB. Para 1 000 altas revertidas, el WAL mediano subió de 1 511 589 a 1 568 741 bytes. Para 200 cambios de estado revertidos, subió de 318 889 a 333 281 bytes. PostgreSQL puede recurrir a la tabla si las páginas tienen cambios recientes y el mapa de visibilidad todavía requiere comprobaciones. Los desplazamientos grandes conservan el costo de recorrer las entradas previas y los fragmentos poco selectivos pueden requerir un escaneo. [Lecturas solo de índice](https://www.postgresql.org/docs/16/indexes-index-only-scans.html)

Un índice parcial de bloqueados usó 23 bloques en su conteo frente a 26 con el compacto y solo atendió ese estado. El candidato con `INCLUDE (name, email, status)` ocupó 53.64 MiB frente a 20.03 MiB del índice de orden actual. Con ambos disponibles, el plan de la página profunda eligió el índice de orden más pequeño y leyó las 25 filas finales por UUID. Se conservaron el B-tree compacto y los compuestos existentes. La búsqueda exacta usa el índice único sobre el correo normalizado por la aplicación y la búsqueda por fragmentos usa los GIN existentes.

La revisión `0004` construye el índice de forma concurrente, limita la espera de bloqueo a cinco segundos y reconstruye un índice inválido que haya dejado una ejecución interrumpida. `make quality-performance` verifica planes de página y de conteo sobre una copia temporal de los índices desplegados con 50 000 filas sintéticas.

## Uso y verificación

Arranca desde la raíz con el [procedimiento Compose](../README.md#primer-arranque). Para usar la API directamente, abre `http://localhost:8000/docs`, selecciona **Authorize** y luego **Try it out**. Con un Bearer vigente, puedes consultarla por Bash sin colocarlo en los argumentos de curl.

```sh
read -rs -p 'Access token: ' access_token
printf '\n'
printf 'Authorization: Bearer %s\n' "$access_token" |
  curl --fail-with-body --header @- http://localhost:8000/customers
unset access_token
```

`make migrate` y `make test` se invocan desde la raíz. Pytest crea bases PostgreSQL temporales separadas por módulo para aplicar las migraciones con los nombres de esquema reales. El rol de prueba de Compose puede crear esas bases. El comando también ejecuta Vitest. El arranque documentado usa Docker y sus dependencias de PostgreSQL y Redis. La ejecución nativa independiente queda sin verificar.

| Capacidad | Implementación | Evidencia |
| --- | --- | --- |
| Alta, listado, detalle, filtro y cambio de estado | Implementados. Paginación y búsqueda en servidor pendientes. | 11 pruebas de backend registradas en la puerta de calidad, incluidas unicidad concurrente y operaciones de clientes. |
| Login e identidad | Implementados, con cuotas. Formato estándar de error OAuth2 pendiente. | Pruebas de JWT, cuenta inactiva, credenciales y cuotas registradas. |
| Salud y observabilidad | Salud PostgreSQL/Redis y trazas de acceso a datos implementadas. | Smoke y consultas de señales registrados. [Observabilidad](../docs/observability.md) |


## Configuración

[settings.py](src/backend/shared/settings.py) carga `backend/.env` mediante una ruta absoluta, combina el entorno del proceso y valida en ejecución. [Alembic](migrations/env.py) requiere únicamente la configuración de PostgreSQL. El aprovisionamiento local crea el archivo con los valores predeterminados de [scripts/environment.py](../scripts/environment.py).

| Claves | Tipo y obligatoriedad | Consumidor y visibilidad |
| --- | --- | --- |
| `BACKEND_DB_HOST`, `BACKEND_DB_NAME`, `BACKEND_DB_USER`, `BACKEND_DB_OPTIONS` | Texto con valores predeterminados | PostgreSQL, API o migraciones según la clave. Privadas. |
| `BACKEND_DB_PORT`, `BACKEND_DB_TIMEOUT_SECONDS` | Enteros en 1–65535 y 1–60 | Conexión del API y migraciones. Privadas. |
| `BACKEND_WORKERS`, `BACKEND_HTTP_CONCURRENCY`, `BACKEND_LOGIN_CONCURRENCY` | Predeterminados 1, 32 y 2 | Procesos Uvicorn y límites de admisión por proceso. |
| `BACKEND_DB_POOL_SIZE`, `BACKEND_DB_POOL_OVERFLOW`, `BACKEND_DB_MAX_CONNECTIONS` | Predeterminados 5, 10 y 100 | El arranque reserva diez conexiones fuera de los pools del API. |
| `INFRA_BACKEND_CPUS`, `INFRA_BACKEND_MEMORY` | Predeterminado 0 | Límites de CPU y memoria del API en Compose. |
| `BACKEND_DB_PASSWORD` | Secreto obligatorio | PostgreSQL, migraciones y API. Privada. |
| `BACKEND_JWT_SECRET` | Secreto obligatorio de al menos 32 bytes | Firma del API. Privada. |
| `BACKEND_REDIS_URL`, `BACKEND_TEST_REDIS_URL` | URL Redis con valor predeterminado | API y pruebas, respectivamente. Privadas. |
| `BACKEND_PORT`, `INFRA_GRAFANA_PORT` | Puertos publicados con valor predeterminado | Docker Compose. |
| `INFRA_GRAFANA_PASSWORD` | Secreto obligatorio para Grafana | Aprovisionamiento y verificación de Grafana. Privada. |
| `INFRA_OTEL_ENDPOINT`, `INFRA_ENVIRONMENT` | URL opcional y etiqueta de entorno con valor predeterminado | Telemetría de API y BFF. Privadas. |

`make lint` comprueba Ruff y el formato. `make typecheck` ejecuta Mypy estricto para código, pruebas, migraciones y herramientas Python.
