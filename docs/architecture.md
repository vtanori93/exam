# Arquitectura y operación

```mermaid
flowchart LR
  Browser[Navegador] -->|HTTP y WebSocket del mismo origen| BFF[SvelteKit y BFF]
  BFF -->|Bearer| API[FastAPI]
  API -->|SQLAlchemy| DB[(PostgreSQL)]
  API -->|Cuotas y avisos de cambios| Redis[(Redis)]
  Migration[Alembic] --> DB
```

Los assessments definen el CRUD parcial, las validaciones, el listado, los estados de interfaz y las pruebas base. El pedido agrega PostgreSQL, las funciones de autenticación, los dos Swagger, BFF, arranque y controles de calidad. La consulta de detalle y la salud, descritas como extras en los PDFs, forman parte de la entrega solicitada.

## Módulos y dependencias

Cada proyecto separa `customers` y `auth` en `domain`, `application`, `infrastructure` y `presentation`. Los contratos del dominio usan entidades y tipos propios. Los casos de uso llaman puertos, los adaptadores implementan esos puertos y la presentación recibe HTTP o renderiza controles. `backend.composition` inyecta repositorios y servicios de autenticación. Las rutas, hooks y módulos de servidor de SvelteKit componen la API del panel.

CQRS separa comandos de alta, cambio de estado e inicio de sesión de consultas de listado, detalle e identidad. Los adaptadores comparten el almacenamiento y las transacciones de PostgreSQL. Los puertos de lectura y escritura tienen operaciones diferentes y pequeñas. Las pruebas sustituyen el puerto de escritura del frontend y el adaptador del backend durante la carrera de unicidad. La autenticación, la persistencia y la validación tienen responsabilidades específicas. Se centralizan la composición, el cliente HTTP, la forma de errores, el procesamiento de formularios y las funciones de presentación. El detector de arquitectura verifica que las capas internas y las utilidades compartidas respeten sus límites.

FastAPI es la frontera autoritativa para las reglas de negocio. El backend decide si una operación procede y determina su resultado. SvelteKit adapta HTTP y presenta los estados, errores y metadatos del contrato. Los controles de captura y las confirmaciones de la interfaz ayudan al usuario durante la interacción. [Regla obligatoria del repositorio](../AGENTS.md#autoridad-de-las-reglas-de-negocio)

## Esquemas PostgreSQL

El esquema `auth` contiene `accounts` y `customer_directory` contiene `customers`. Los adaptadores SQLAlchemy califican cada tabla con su esquema. El historial de Alembic y la extensión `pg_trgm` se administran en `public` con la configuración estándar. La revisión `0003` mueve las tablas con sus índices y restricciones en una sola transacción. La revisión `0004` crea de forma concurrente el índice compacto del conteo. Consulta las medidas y el procedimiento de actualización. [Índices y migración](../backend/README.md#consultas-paginación-e-índices)

## Sesión y API

El backend confirma credenciales con Argon2id y emite HS256 con un secreto técnico aleatorio persistente de 32 bytes, codificado en hexadecimal. Usa un UUID estable en `sub`, valida firma, emisor, audiencia y vigencia de los claims, y consulta el estado activo de la cuenta. Tras 15 minutos el usuario inicia sesión de nuevo. Cerrar sesión elimina la cookie. Un JWT emitido sigue vigente hasta su expiración mientras la cuenta continúe activa.

La cookie `customer_session` tiene `HttpOnly`, `SameSite=Lax` y `Secure` sobre HTTPS. SvelteKit protege las páginas en el servidor mediante el hook de validación de identidad y guards en cargas y acciones. Los endpoints de BFF devuelven un 401 JSON para solicitudes sin credenciales y FastAPI vuelve a validar los tokens. Las respuestas de SvelteKit usan `no-store`. El BFF valida el origen y el tipo de contenido antes de reenviar escrituras, junto con las protecciones de CSRF del framework. Conecta con un destino fijo y un límite de cinco segundos. El token permanece fuera de los datos SSR y de los almacenes JavaScript. El formulario de Swagger conserva un token separado en memoria.

### Respuestas de negocio y errores

Las operaciones JSON de negocio usan `success`, `data`, `error` y `meta` para todos los estados HTTP. El BFF conserva una envoltura válida, conserva la correlación y normaliza respuestas de error de la infraestructura o del router. Una respuesta exitosa de negocio con estructura inválida se convierte en 502. Los errores de campo publican `field`, `code` y `message`. Cuando corresponden, se conservan `Allow`, `WWW-Authenticate` y `Retry-After`.

El endpoint de token conserva la respuesta OAuth2 para Swagger. La salud, el documento de OpenAPI, las respuestas sin cuerpo y el WebSocket conservan su protocolo. El cliente transforma las fallas HTTP y de red al mismo tipo interno y el inicio de sesión interpreta `invalid_grant` como credenciales rechazadas. Las lecturas del directorio admiten un reintento tras una falla transitoria de red o un 502, 503 o 504 sin `Retry-After`. Las escrituras se envían una sola vez. Una solicitud obsoleta conserva su cancelación.

## Redis y límites de inicio de sesión

### Capacidad HTTP

Configura `BACKEND_WORKERS` para separar el trabajo entre procesos y `BACKEND_HTTP_CONCURRENCY` para limitar las solicitudes de negocio simultáneas por proceso. Los valores predeterminados son 1 y 32. El límite agregado es teórico porque cada proceso admite su propio tráfico. Al saturarse, responde 503 con `Retry-After` y respeta el protocolo de negocio u OAuth2 que corresponda. La ruta de salud y los WebSocket quedan fuera de ese límite. `BACKEND_LOGIN_CONCURRENCY` limita por separado la autenticación simultánea por proceso. Su valor predeterminado es 2 para acotar la memoria que usa Argon2id.

Configura `BACKEND_DB_POOL_SIZE` y `BACKEND_DB_POOL_OVERFLOW` por proceso. El arranque valida que el máximo agregado de conexiones deje diez libres dentro de `BACKEND_DB_MAX_CONNECTIONS`, que Compose aplica a PostgreSQL. Ajusta los límites de CPU y memoria del contenedor del API con `INFRA_BACKEND_CPUS` e `INFRA_BACKEND_MEMORY`. El valor `0` usa los recursos que permite el entorno Docker. Dimensiona también PostgreSQL, Redis, la webapp y la observabilidad al reservar recursos del host. Los datos de PostgreSQL crecen en el volumen `data` y usan el almacenamiento asignado a Docker por el host.

Compose rota los registros de contenedor de PostgreSQL, Redis, FastAPI y SvelteKit. Mide la configuración con tráfico autenticado y datos representativos antes de comprometer un objetivo de latencia o rendimiento. Las lecturas, las escrituras y el inicio de sesión tienen costos distintos. Registra el hardware, los límites efectivos, el número de solicitudes exitosas, el porcentaje de rechazos y la latencia p95.

En un proyecto Compose aislado, el API con dos procesos, límite de ocho solicitudes por proceso, dos CPU y 512 MiB completó 80 lecturas autenticadas sobre un directorio vacío con ocho clientes simultáneos. La p95 fue de 60.5 a 82.0 ms en dos ejecuciones. Una ráfaga de 32 lecturas durante un bloqueo temporal de prueba registró 16 rechazos 503 con `Retry-After` y el API volvió a responder 200 al liberar el bloqueo.

### Cuotas de autenticación

FastAPI aplica dos cuotas antes de consultar cuentas o verificar Argon2id. Acepta hasta 120 solicitudes de credenciales por minuto en total y hasta 12 por usuario normalizado. Cada contador tiene una ventana fija de 60 segundos desde su primer incremento. Redis usa `INCREX` para incrementar hasta el límite y fijar el vencimiento en una sola operación. El BFF y el acceso directo a la API comparten estos límites. Si se alcanza una cuota, la respuesta es 429 con `Retry-After: 60`.

Redis almacena contadores temporales por huella SHA-256 del usuario normalizado y un contador global. Compose ejecuta Redis 8.12 en una red interna de autenticación y sin publicar su puerto. Reiniciar Redis reinicia las cuotas. PostgreSQL conserva las cuentas y los clientes. Si Redis falla, la emisión de JWT y la comprobación de salud devuelven 503. Los JWT vigentes todavía permiten consultar identidad y operar sobre clientes mientras PostgreSQL esté disponible.

[Referencia de INCREX en Redis](https://redis.io/docs/latest/commands/increx/)

## Actualizaciones en tiempo real

El directorio abre un WebSocket de solo lectura en `/api/customers/events`. El servidor Node del BFF exige el origen configurado y reenvía la sesión al endpoint WebSocket de FastAPI como Bearer. FastAPI verifica el JWT y la cuenta activa antes de aceptar la conexión, antes de enviar avisos y cada 15 segundos mientras permanece inactiva.

Los comandos de alta y cambio de estado publican un aviso en Redis Pub/Sub después de confirmar la transacción. El aviso contiene únicamente `customers.changed`. El navegador vuelve a consultar el listado protegido por HTTP con el filtro vigente. Al reconectarse vuelve a cargar el directorio y, cada 30 segundos, consulta HTTP para recuperar avisos perdidos por una interrupción. La lectura, la validación y la persistencia de clientes siguen en FastAPI y PostgreSQL.

El navegador cierra el socket al salir del directorio. Compose ejecuta `node server.ts`, que registra el upgrade sobre el servidor generado por el adaptador Node. Usa ese punto de entrada al iniciar una compilación fuera de Compose.

## Configuración

| Variable | Valor o responsabilidad |
| --- | --- |
| `FRONTEND_PORT`, `BACKEND_PORT` | Puertos locales, 3000 y 8000 por defecto. Docker vincula los puertos a loopback. |
| `FRONTEND_ORIGIN` | Origen público exacto, incluido esquema y puerto. |
| `FRONTEND_API_URL` | URL privada del BFF hacia FastAPI. |
| `BACKEND_DB_PASSWORD` | Contraseña técnica del rol de PostgreSQL. |
| `BACKEND_JWT_SECRET` | Clave privada de firma JWT. |

`make up` crea `backend/.env` y `frontend/.env` con permisos `600` y conserva los valores existentes. Conserva la configuración técnica junto al volumen correspondiente. PostgreSQL usa su contraseña técnica al inicializar el volumen. Si cambias ese valor más tarde, coordina el cambio con la contraseña del rol de PostgreSQL. Mantén `.env` fuera de Git. El script `scripts/create_user.py` envía la contraseña elegida por entrada estándar al backend, que guarda el hash Argon2id. PostgreSQL arbitra la unicidad del usuario al insertar.

### Diagnóstico

Si falla el arranque, consulta `make status` y `make logs`. Si el navegador informa un origen rechazado, verifica `FRONTEND_ORIGIN` y abre esa URL. Si los puertos están ocupados, ajusta los valores afectados en el archivo del proyecto correspondiente y repite `make up`. Si falta el registro de Alembic en un entorno nuevo, aplica `make migrate` con la base levantada. Una indisponibilidad del backend devuelve 503 en el BFF y permite reintentar el listado.

`make down` conserva los datos. `make reset` elimina los contenedores, redes, volúmenes e imágenes locales de Compose del portal y ejecuta `make up` con una base vacía. Conserva los archivos `.env` para el arranque sin credenciales. La prueba E2E elimina únicamente su propio volumen temporal.

## Tecnologías y fuentes

Python 3.14 y Node 24 son las series base de los contenedores fijados por digest. Los manifiestos fijan FastAPI, Pydantic, SQLAlchemy, Alembic, Psycopg, PyJWT, Argon2, Svelte 5, SvelteKit 3 y su adaptador Node compatible. npm y uv fijan dependencias completas. Se revisaron los metadatos de compatibilidad de las versiones instaladas, la migración a SvelteKit 3 y los avisos oficiales de FastAPI y SvelteKit. [Documentación de SvelteKit 3](https://svelte.dev/docs/kit/migrating-to-sveltekit-3) · [Adaptador Node](https://svelte.dev/docs/kit/adapter-node) · [Avisos de FastAPI](https://github.com/fastapi/fastapi/security/advisories) · [Avisos de SvelteKit](https://github.com/sveltejs/kit/security/advisories)

## Interacción y diálogos

El layout raíz crea el controlador por instancia y monta DialogHost. Abre una variante question, confirmation o error con una clave estable para deduplicar. Ejecuta la mutación después de accepted. El adaptador submission aplica ese flujo y evita envíos repetidos. Para errores HTTP usa errorDialog y conserva los mensajes asociados al campo.

El directorio consulta GET /api/customers con search, status, page y page_size. PostgreSQL filtra y ordena antes de aplicar el límite. La respuesta incluye el arreglo en data y el total filtrado en meta.pagination. X-Total-Count queda disponible para clientes que consumen el encabezado. Los tamaños admitidos son 25, 50, 75 y 100.

La navegación existente es una barra superior flexible. En la edición de estado, la salida interna con cambios pendientes abre una pregunta propia. Una recarga, un cierre de pestaña o una salida completa puede activar el aviso que controla el navegador, sujeto a interacción previa y soporte.

La prueba responsiva recorre 320, 360, 390, 430, 768, 820, 1024, 1280, 1440 y 1920 píxeles CSS. Para evaluación humana, pide completar acceso, búsqueda, paginación, alta, cambio de estado y recuperación sin explicar la interfaz. Registra dispositivo, navegador, orientación, zoom, ayudas, retrocesos y errores por tarea. La evaluación con participantes, teclado virtual y lectores de pantalla requiere sesiones y equipo disponibles.
