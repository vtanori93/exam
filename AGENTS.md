# Guía para trabajar en el portal de clientes

## Alcance y fuentes de verdad

Estas reglas aplican al repositorio. Atiende primero la solicitud vigente y las instrucciones aplicables al archivo que modifiques. Conserva los cambios del usuario. Este documento orienta el trabajo técnico y no concede autorización para desplegar, publicar, enviar información, usar producción ni borrar datos.

Usa los assessments de Backend Python/FastAPI y Frontend Svelte/SvelteKit cuando estén disponibles para el alcance funcional. El prompt maestro y los requisitos vigentes definen el objetivo. Para el comportamiento actual, revisa código, migraciones, pruebas y configuración antes de confiar en un README. La sección de brechas distingue los requisitos pendientes de lo implementado.

- Operación y arquitectura: [README](README.md), [arquitectura](docs/architecture.md), [Makefile](Makefile), [Compose](compose.yaml), [valores predeterminados](scripts/environment.py). Lee los valores predeterminados y los esquemas de configuración para conocer las variables. Mantén los secretos de `.env` fuera de tus entregables.
- Backend: [README](backend/README.md), [manifiesto](backend/pyproject.toml), [lockfile](backend/uv.lock), [Dockerfile](backend/Dockerfile), [módulos](backend/src/backend/modules/), [composición](backend/src/backend/composition.py), [aplicación FastAPI](backend/src/backend/main.py) y [migraciones](backend/migrations/).
- Frontend: [README](frontend/README.md), [manifiesto](frontend/package.json), [lockfile](frontend/package-lock.json), [Dockerfile](frontend/Dockerfile), [tipos estrictos](frontend/tsconfig.json), [módulos](frontend/src/lib/modules/), [rutas](frontend/src/routes/) y [adaptadores del BFF](frontend/src/lib/server/).
- Controles: [pruebas del backend](backend/tests/), [pruebas del frontend](frontend/tests/), [calidad](docs/quality.md), [diseño](docs/design.md) y [observabilidad](docs/observability.md).

## Organización y arquitectura

- Mantén exactamente dos proyectos de aplicación, `backend` y `frontend`. Usa Python, FastAPI, Pydantic, SQLAlchemy, PostgreSQL y Alembic en el backend. Usa Svelte, SvelteKit y TypeScript estricto en el frontend. El BFF vive en el servidor de SvelteKit y el navegador consume rutas del mismo origen. Compose mantiene los servicios auxiliares como infraestructura.
- Escribe documentación, comentarios, docstrings, descripciones de Swagger y mensajes propios en español de México (`es-MX`). Usa inglés para identificadores, archivos técnicos, campos, rutas y ejemplos de código. Conserva en inglés los valores del contrato. Distingue las etiquetas de herramientas externas de los textos que controla el portal.
- Organiza `auth` y `customers` por `domain`, `application`, `infrastructure` y `presentation` en ambos proyectos. Mantén el dominio independiente de frameworks. Haz que la aplicación coordine casos de uso mediante dominio y puertos, y que infraestructura implemente esos puertos. Presentación transforma entradas y salidas. La composición conecta implementaciones y puertos.
- Mantén dominio y aplicación independientes de UI, persistencia y SDK de telemetría. Evita ciclos, importaciones indebidas entre capas y cruces directos de módulos. Las utilidades compartidas son independientes de los módulos de negocio.
- Separa escrituras y lecturas mediante comandos y consultas, como en los módulos existentes. CQRS permite compartir PostgreSQL y el modelo persistente. Aplica SOLID con responsabilidades concretas, contratos pequeños e inversión de dependencias. Reutiliza adaptadores y componentes cuando compartan comportamiento comprobable y conserva abstracciones con una necesidad real.

### Autoridad de las reglas de negocio

Toda la lógica de negocio debe residir en `backend`. Este requisito es obligatorio. Define y aplica allí las reglas que determinan los resultados y los cambios de estado, incluida la autorización de negocio, la validación y normalización canónicas, los valores predeterminados, las transiciones e invariantes, la unicidad, los filtros y la paginación. Cada operación debe hacer cumplir esas reglas cuando se invoca directamente desde FastAPI.

El frontend y el BFF capturan datos, coordinan la interacción y adaptan el transporte. Pueden validar la forma de un mensaje, mostrar ayuda o restricciones de captura y controlar la sesión del navegador y el origen de la solicitud. El resultado de negocio y los errores de validación autoritativos provienen del backend. Consume los estados, errores y metadatos del contrato, y evita implementar una segunda regla que pueda decidir un resultado distinto.

Al agregar o mover una regla de negocio, verifica el caso de uso y el endpoint de FastAPI, incluido el acceso sin frontend. Comprueba que el BFF conserve la respuesta y que la UI represente sus estados y errores.

## Clientes, autenticación y seguridad

- Mantén `id`, `name`, `email`, `status` y `created_at`. El servidor genera el UUID y el instante UTC, conserva la fecha al actualizar y crea clientes en `PENDING`. Los estados válidos son `ACTIVE`, `PENDING` y `BLOCKED`. Aplica `trim` y validación de nombre. Normaliza y valida el correo de forma consistente con `casefold` y el validador existente. Usa consultas parametrizadas, transacciones y Alembic para cambios de esquema. Traduce a 409 únicamente la violación de `uq_customers_email`; preserva el tratamiento de otras fallas.
- FastAPI valida firma, algoritmo permitido, `sub`, `iat`, `exp`, `iss` y `aud`, y comprueba la cuenta activa incluso en acceso directo a endpoints protegidos. Usa Argon2id para contraseñas. Mantén credenciales, JWT y otros secretos fuera de código, logs y telemetría.
- Conserva el guard de servidor, cookie `HttpOnly`, `SameSite=Lax` y `Secure` bajo HTTPS, protección de origen/CSRF y logout por POST. Evita exponer el JWT del dashboard en JavaScript, almacenamiento del navegador o HTML serializado. Borrar la cookie finaliza esa sesión del navegador. El JWT emitido conserva su vigencia según el contrato de revocación.
- Usa Redis para cuotas temporales y avisos WebSocket de invalidación. Conserva la autorización del WebSocket y reconsulta los datos protegidos por HTTP después de un aviso. PostgreSQL es la fuente de datos de negocio.

## Contrato objetivo de API

Usa una sola abstracción tipada para respuestas JSON de negocio. El siguiente ejemplo es un fixture ilustrativo del contrato objetivo, sin evidencia de una ejecución.

```json
{
  "success": true,
  "data": [],
  "error": null,
  "meta": {
    "request_id": "request-id",
    "trace_id": null,
    "timestamp": "2026-01-01T00:00:00Z",
    "pagination": {
      "page": 1,
      "page_size": 25,
      "total_items": 0,
      "total_pages": 0,
      "has_next": false,
      "has_previous": false
    }
  }
}
```

- En un recurso individual, `data` contiene el objeto. En un listado, contiene el arreglo. En operaciones sin paginación, `meta.pagination` es `null`. En errores, `success` es `false`, `data` es `null` y `error` contiene `code` estable en inglés, `message` seguro en `es-MX` y `details` estructurados. Cada error de campo usa `field`, `code` y `message`. Usa identificadores reales o `null` cuando corresponda y marca el instante en UTC.
- Centraliza modelos, catálogo de errores, fábricas de respuestas, validación y handlers de negocio, validación, HTTP y excepciones inesperadas. Conserva el estado HTTP y encabezados relevantes, como `WWW-Authenticate` y `Retry-After`. Excluye de los detalles valores enviados sensibles, contraseñas, JWT, SQL, stack traces y mensajes internos. Selecciona los campos públicos de Pydantic sin copiar `input` ni `ctx` indiscriminadamente.
- El BFF preserva el contrato una vez. Aplica el mismo formato a sus errores propios de autorización, transporte y timeout. Deriva tipos del cliente de OpenAPI o comprueba su equivalencia, y valida el esquema de respuesta antes de consumirlo.
- Usa adaptadores y pruebas separados para OAuth2, con campos y códigos estándar de token y error; OpenAPI, con su documento raíz; `/health`, con su contrato explícito; 204, con cuerpo ausente; archivos, streaming, WebSocket, recursos Swagger y acciones nativas de SvelteKit, con sus propios protocolos.
- El listado paginado con este contrato sustituye el requisito anterior de devolver directamente un arreglo ilimitado desde `GET /customers`. Coordina el cambio de FastAPI, BFF, OpenAPI, cliente y pruebas en una misma entrega.

## Cliente HTTP y estados del frontend

Centraliza transporte tipado, validación de contrato, normalización de errores, correlación, cancelación y reintentos. Las pantallas consumen resultados normalizados y comparten componentes de mensajes y acciones. Distingue datos, vacío, carga inicial, actualización y envío. Trata respuestas no JSON, schemas inválidos y errores desconocidos como fallas controladas. Una cancelación obsoleta se descarta sin un mensaje de error visible.

| Escenario | Política |
| --- | --- |
| Credenciales rechazadas o 401 | Distingue login fallido de sesión vencida. Interpreta OAuth2 `invalid_grant` por código, aun con un estado distinto de 401. Ante sesión vencida, lleva al login una vez y evita ciclos. |
| 403 y 404 | Comunica acceso denegado sin cerrar sesión por ese motivo. Distingue recurso inexistente de ruta o configuración incorrecta. |
| 409 y 422 | Presenta el conflicto o los errores estructurados y asocia el mensaje al campo correspondiente. |
| 429 | Respeta `Retry-After` y comunica la espera. |
| 5xx, timeout, desconexión o indisponibilidad | Informa el estado recuperable. Reintenta solo lecturas elegibles con límite y espera progresiva. Un resultado incierto de mutación solo permite reintento automático con idempotencia y deduplicación comprobadas. |

Propaga señales de cancelación, cancela solicitudes obsoletas y descarta respuestas tardías para conservar el estado más reciente. Mantén esta política compartida entre las pantallas y las acciones que consuman la API.

## Paginación e índices

- Pagina en servidor. Usa `page` entero desde 1 y `page_size` exclusivamente en `25`, `50`, `75` o `100`. Los valores predeterminados son 1 y 25 y el máximo es 100. Rechaza parámetros inválidos con el contrato de validación. Aplica permisos, búsqueda y filtros antes de un orden determinista con desempate único, por ejemplo `created_at DESC, id DESC`, y luego pagina. El conteo usa los mismos filtros y permisos. Documenta la consistencia del conteo y la página ante escrituras concurrentes.
- Un listado sin coincidencias devuelve éxito, `data=[]`, totales cero y navegación deshabilitada. Una página válida fuera del rango devuelve colección vacía y metadatos reales. El paginador permite volver a una página disponible sin bucles ni totales inventados. Reinicia en la primera página al cambiar búsqueda, filtros, orden o tamaño. Evita descargar la colección para paginar en el navegador.
- Evalúa costo del conteo y páginas profundas. Si se justifica cursor/keyset, define su contrato y un paginador compatible con los mismos tamaños, sin inventar saltos, páginas ni totales.
- Interpreta superíndices como índices compuestos, parciales, de expresión, de cobertura o especializados. Evalúa la unicidad del correo normalizado, `(created_at, id)`, `(status, created_at, id)`, cobertura con `INCLUDE` y `pg_trgm` para búsquedas por fragmentos cuando corresponda. Cada índice requiere migración, propósito y evidencia de beneficio frente a costos de escritura, espacio y mantenimiento. Usa `EXPLAIN (ANALYZE, BUFFERS)` con datos representativos en un entorno de pruebas autorizado y registra la evidencia.

## Diseño, accesibilidad y operación

- Usa Candara local en los pesos 400 y 700, con respaldo, `font-display` y tokens tipográficos. Conserva el sistema de [tokens y componentes compartidos](frontend/src/lib/shared/presentation/) y el catálogo protegido `/components`. Usa controles propios tipados para entradas y contraseña, búsqueda, selectores, radios, tablas, botones, paginadores y tamaños de página. Las primitivas headless son válidas con presentación propia. Usa calendarios y diálogos cuando tengan un flujo real. Distingue fechas civiles de timestamps UTC y mantiene `created_at` como dato del servidor.
- Centraliza estados de foco, selección, solo lectura, deshabilitado, carga, validación, éxito y error según cada control. Conserva etiquetas, teclado, retorno de foco y objetivo WCAG 2.2 AA. El paginador se basa en metadatos reales. Comprueba flujos a 320, 360, 390, 768, 820, 1024, 1280, 1440 y 1920 px CSS, incluyendo orientación, teclado virtual, zoom, controles abiertos, textos largos y ausencia de desbordamiento global.
- Conserva OpenAPI canónico en FastAPI y Swagger funcional en ambos proyectos. Extiende el contrato del BFF con sus operaciones exclusivas, como `POST /api/telemetry`. Verifica **Authorize** y **Try it out**. Respeta los formatos propios de OAuth2 y OpenAPI.
- `make up` arranca el portal y aplica las migraciones. `./scripts/create_user.py` crea `support@support.mx` sin solicitar datos y lee la contraseña de `.support-password`, que permanece fuera de Git. Para otra cuenta usa `--email`. El alta exige un correo válido y una contraseña de 8 a 128 caracteres con mayúscula, minúscula, número y carácter especial. El servidor guarda solo el hash Argon2id. La validación aislada usa un archivo de contraseña externo.
- Mantén [configuración de observabilidad](infrastructure/observability/) versionada con Collector, Prometheus, Loki, Tempo y Grafana. La instrumentación pertenece a infraestructura y composición. Correlaciona logs, métricas y trazas BFF/API/SQL. Sanitiza eventos del navegador y centraliza redacción, cardinalidad, colas y retención. Aprovisiona dashboards y permite operar el portal cuando la telemetría falla. Consulta la [guía de observabilidad](docs/observability.md) para investigar y probar señales.

## Flujo de trabajo y calidad

1. Lee las capas afectadas, sus consumidores, schemas, migraciones y pruebas. Sitúa el cambio en su frontera y conserva los protocolos y contratos vigentes salvo que la tarea autorice su evolución.
2. Implementa el cambio con nombres y lógica coherentes. Coordina adaptadores, documentación y pruebas. Valida contratos, vulnerabilidades y licencias en las fuentes correspondientes si cambias dependencias.
3. Ejecuta los controles pertinentes en un entorno autorizado. Para el contrato objetivo, cubre errores, sanitización, estados HTTP, OAuth2, doble envoltura, cancelación, respuesta obsoleta, tamaños de página, vacío, fuera de rango y componentes con teclado. Valida paginación e índices con datos de prueba representativos.
4. Actualiza la documentación afectada y reporta qué se ejecutó, con resultado, y qué queda pendiente. Conserva evidencia para cobertura, rendimiento y accesibilidad. Exige resultados reales y corrige fallos sin ocultarlos ni desactivar controles para aprobar.

### GitFlow, commits y publicación obligatorios

1. Antes de editar por cada solicitud nueva, crea una rama de trabajo desde la base aplicable y conserva los cambios existentes del usuario. Usa `feature/<tema>` para trabajo que integra en `develop`, `release/<versión>` para preparar una entrega y `hotfix/<tema>` para corregir una entrega en `master`. Integra el proyecto terminado en `master`. Sincroniza las entregas y correcciones con `develop` cuando esa rama exista.
2. Usa Conventional Commits con el formato `tipo(alcance): descripción` en el encabezado. Usa `feat` para funcionalidad, `fix` para correcciones, `docs` para documentación, `test` para pruebas, `refactor` para reorganización, `perf` para mejoras de rendimiento, `ci` para automatización y `chore` para configuración o mantenimiento. Ejemplo de alta inicial en Git, `chore(repo): registra la configuración inicial del portal`.
3. Documenta cada cambio que vaya a Git. El commit explica qué cambió, por qué y qué se verificó. La documentación afectada refleja el comportamiento y el PR resume el alcance, los resultados reales de los controles y las limitaciones relevantes. Mantén secretos, archivos `.env` y reportes generados fuera del commit.
4. Publica solo cuando el usuario pida subir los cambios. Antes del primer push y de cualquier actualización del PR, ejecuta `make --keep-going lint-frontend typecheck quality-env quality` sobre el contenido final en un entorno local autorizado. Todos los controles deben terminar con código cero. Cualquier fallo bloquea el push, la apertura del PR y el merge hasta corregir el hallazgo y repetir los controles. Un commit puede conservarse localmente mientras la publicación esté bloqueada.
5. Con calidad local aprobada y autorización del usuario, publica mediante un PR como flujo habitual. Cumple las reglas de protección del repositorio y los checks obligatorios que estén configurados. Si el usuario autoriza expresamente la integración directa, integra en `master` mediante avance rápido cuando su historial lo permita. Mantén los cambios en la rama de trabajo si falta la rama base remota o el repositorio rechaza la integración.

[Flujo de publicación y evidencia](docs/quality.md#gitflow-y-validación-local)

### Comandos definidos en el repositorio

| Comandos | Uso y condiciones |
| --- | --- |
| `make help`, `make status`, `make logs` | Consulta comandos, servicios y registros del entorno local. |
| `make up`, `make down`, `make migrate`, `make reset-password` | Operación local explícita. `down` conserva volúmenes. `migrate` aplica cambios al entorno configurado. |
| `make lint`, `make typecheck`, `make build-check` | Ruff, mypy, ESLint, Prettier, svelte-check, importación del backend y compilación del frontend. |
| `make quality-architecture`, `make quality-duplicates`, `make quality-dead` | Grafo y reglas de capas, jscpd y Vulture/Knip. |
| `make quality-dependencies`, `make quality-security` | Locks, metadatos y auditorías con pip-audit y npm audit. Requieren acceso a sus registros. |
| `make test`, `make smoke`, `make e2e` | Pytest y Vitest, smoke sobre servicios activos y Playwright con entorno temporal, respectivamente. |
| `make quality-ui`, `make quality-accessibility`, `make test-responsive`, `make test-visual` | Controles de UI, axe y teclado, matriz y referencias visuales en entorno temporal. |
| `make observability-check` | Consulta señales y prueba alertas. Detiene y restaura el Collector, por lo que requiere un entorno autorizado para esa interrupción. |
| `make quality` | Puerta de CI con lint, tipos, compilación, arquitectura, duplicación, código muerto, dependencias, auditorías, pruebas, smoke, observabilidad y E2E. Requiere servicios activos y acceso a los registros. |

El umbral de jscpd es 0 % en `backend/src` y `frontend/src`, con bloques de al menos seis líneas y 60 tokens. Consulta [el alcance y las excepciones](docs/quality.md). Mantén las excepciones concretas y justificadas. Revisa dependencias directas y transitivas de los locks y distingue desactualización, deprecación, retiro y vulnerabilidad. Una auditoría incompleta falla como «sin verificar».

## Brechas observadas

- **Envoltura y errores.** FastAPI y el BFF usan la envoltura de negocio. OAuth2 conserva su contrato y distingue `invalid_grant` de sesiones vencidas.
- **Listado y paginador.** PostgreSQL aplica búsqueda, estado, orden estable y paginación. El frontend valida el total y la página con los datos de `meta.pagination`.
- **Índices y rendimiento.** La migración `0002` agrega índices de orden, estado y búsqueda. La medición con 500 000 clientes sintéticos registra planes y costos de escritura. El conteo exacto, los patrones poco selectivos y las páginas profundas siguen dependiendo de la carga. [Evidencia de PostgreSQL](backend/README.md#medición-del-directorio)
- **Estados HTTP del cliente.** Existen adaptadores por módulo, errores compartidos, timeout del BFF y protección parcial frente a respuestas tardías en el listado. El directorio cancela solicitudes obsoletas y propaga su cancelación. Los formularios y el directorio respetan `Retry-After`. Queda pendiente una política general de reintentos.
- **Diseño y evidencia.** Candara se sirve localmente desde los archivos del portal. El filtro usa `SelectField` con lista propia y respaldo nativo, y el formulario de estado usa `RadioGroup`. La evidencia documentada de tamaño corresponde a emulación.
- **Cobertura pendiente.** `make quality` tiene controles para la implementación actual. Las pruebas de aceptación del nuevo contrato, doble envoltura y cancelación se incorporan al implementar esas funciones. No hay un comando independiente para validar la paginación ni evidencia de rendimiento de sus índices.


## Entorno y controles de calidad

Mantén exactamente dos archivos dotenv activos, `backend/.env` y `frontend/.env`. Las variables del proceso tienen precedencia. Usa el wrapper de Compose desde Make para cargar ambos de forma explícita y proyectar solo las claves de cada servicio. Coloca las lecturas de entorno en los adaptadores de configuración y arranque. Mantén privadas las variables del BFF.

Escribe código propio con tipos estrictos. Valida los datos externos antes de usarlos. Ejecuta `make lint-frontend`, `make typecheck`, `make quality-env` y `make quality` sobre el cambio final. La validación aislada inyecta configuración sintética con `PORTAL_ISOLATED=1`.

## Diálogos y experiencia

Usa el controlador del layout para preguntas, confirmaciones y errores. Comparte el host y su gestión de foco. Usa retroalimentación persistente para éxitos y mensajes asociados al campo para validación. Evita avisos flotantes transitorios y APIs nativas de confirmación de la aplicación. Consulta el estado de las escrituras inciertas antes de enviarlas otra vez.
