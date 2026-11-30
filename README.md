# Panel de clientes

Registra clientes, consulta el directorio y cambia su estado desde un panel web. El espacio contiene dos aplicaciones, `backend` con FastAPI y `frontend` con SvelteKit y su BFF. PostgreSQL conserva las cuentas y los clientes. Redis mantiene las cuotas temporales de inicio de sesión y distribuye avisos para actualizar el directorio en tiempo real.

## Arquitectura y límites de confianza

El navegador usa el BFF de SvelteKit para las pantallas, las acciones y las rutas del mismo origen. El BFF verifica sesión y origen según la operación. FastAPI verifica el JWT y la cuenta activa, incluso cuando se consulta directamente desde su Swagger. PostgreSQL es la fuente de datos. Redis controla intentos de acceso y distribuye avisos de cambios. El WebSocket envía avisos y la interfaz vuelve a consultar los datos por HTTP.

```mermaid
flowchart LR
  Browser["Navegador"]
  Operator["Operador local"]
  subgraph Apps["Aplicaciones"]
    Frontend["frontend · SvelteKit y BFF"]
    Backend["backend · FastAPI"]
  end
  subgraph Internal["Infraestructura"]
    DB[("PostgreSQL")]
    Redis[("Redis")]
    Collector["OpenTelemetry Collector"]
    Prometheus["Prometheus"]
    Stores["Loki · Tempo"]
    Grafana["Grafana"]
  end
  Browser -->|"Mismo origen · HTTP y WebSocket"| Frontend
  Frontend -->|"Bearer · traceparent"| Backend
  Operator -->|"Swagger de FastAPI · Bearer"| Backend
  Backend --> DB
  Backend --> Redis
  Frontend --> Collector
  Backend --> Collector
  Collector -->|"Logs y trazas"| Stores
  Prometheus -->|"Scrape"| Collector
  Grafana -->|"Consultas"| Stores
  Grafana -->|"Consultas"| Prometheus
  Operator -->|"Credencial independiente"| Grafana
```

Compose publica frontend, backend y Grafana en loopback. PostgreSQL, Redis y los receptores y almacenes de telemetría usan redes internas de Compose. Para contratos y fronteras específicas consulta [backend](backend/README.md), [frontend](frontend/README.md) y [arquitectura](docs/architecture.md).

| Ubicación | Responsabilidad |
| --- | --- |
| [backend](backend/) | API, módulos de dominio, persistencia, migraciones y pruebas. |
| [frontend](frontend/) | Pantallas, BFF, servidor Node, sistema visual y pruebas de navegador. |
| [infrastructure/observability](infrastructure/observability/) | Configuración de señales, alertas y paneles. |
| [scripts](scripts/) | Inicialización, pruebas y diagnósticos que invoca [Makefile](Makefile). |
| [docs](docs/) | Arquitectura, diseño, operación y calidad. |
| [AGENTS.md](AGENTS.md) | Reglas de trabajo y requisitos objetivo. |

| Área | Versiones declaradas | Fuente |
| --- | --- | --- |
| Backend | Python 3.14, FastAPI 0.165.0, Pydantic 2.14.4, SQLAlchemy 2.1.9, Alembic 1.20.1 | [Manifiesto](backend/pyproject.toml), [lock](backend/uv.lock), [imagen](backend/Dockerfile) |
| Frontend | Node 24 en Docker, Svelte 5.59.2, SvelteKit 3.4.1, adapter-node 6.0.6, TypeScript 6.0.3, Swagger UI 5.36.0 | [Manifiesto](frontend/package.json), [lock](frontend/package-lock.json), [imagen](frontend/Dockerfile) |
| Infraestructura | PostgreSQL 16, Redis 8.12.0, Collector 0.166.0, Prometheus 3.16.0, Loki 3.7.11, Tempo 3.1.1 y Grafana 13.3.2 | [Imágenes fijadas por digest](compose.yaml) |

## Primer arranque

Necesitas Docker con Compose y BuildKit, Make y Python 3.9 o superior para los scripts locales. En macOS usa Docker Desktop y las herramientas de línea de comandos de Xcode para Make. En Linux usa Docker Engine con el complemento Compose. En Windows trabaja desde WSL2 con Docker Desktop integrado a tu distribución e instala Make y Python allí. Los servicios y las herramientas de calidad se instalan en sus imágenes.

```sh
make up
```

El portal arranca y aplica las migraciones sin solicitar credenciales de usuario. Una vez disponible, crea la cuenta de soporte ejecutando el script directamente.

```sh
./scripts/create_user.py
```

El comando sin argumentos crea `support@support.mx` con la contraseña de `.support-password`, un archivo versionado de una sola línea en la raíz del repositorio. Esta contraseña es pública y se usa en la demo. Para otros entornos, indica `--email` y `--password-file` con un archivo privado de permisos `600` o `400`. La ejecución no requiere `sudo` ni solicita datos. Si falta el archivo, el comando indica su ruta y termina.

Para dar de alta otra cuenta, ejecuta `./scripts/create_user.py --email usuario@example.com`. En una terminal, el script pide la contraseña de forma oculta y solicita confirmación. El correo debe ser válido y tener hasta 64 caracteres. La contraseña debe tener de 8 a 128 caracteres e incluir al menos una mayúscula, una minúscula, un número y un carácter especial. El portal usa el correo como usuario de acceso, guarda el hash Argon2id en PostgreSQL y rechaza correos duplicados.

| Acceso local | URL |
| --- | --- |
| Panel | [http://localhost:3000](http://localhost:3000) |
| Swagger del BFF | [http://localhost:3000/docs](http://localhost:3000/docs) |
| Swagger de FastAPI | [http://localhost:8000/docs](http://localhost:8000/docs) |
| Operación en Grafana | [http://localhost:3001](http://localhost:3001) |

Ejecuta `make reset-password` para cambiar la contraseña de una cuenta existente. `make down` detiene el entorno y conserva su volumen. `make up` vuelve a iniciarlo con los mismos datos.

### Alta sin terminal

Proporciona un archivo regular externo al repositorio con una sola línea y permisos `600` o `400`. El script envía las credenciales por entrada estándar al backend.

```sh
./scripts/create_user.py --email usuario@example.com --password-file /ruta/privada/password
```

Agrega `--reset` al comando si necesitas actualizar una cuenta existente en modo no interactivo. Para cuentas anteriores registradas con nombre de usuario, usa `--reset --username` con ese identificador.

Los valores predeterminados se declaran en [scripts/environment.py](scripts/environment.py). `make up` genera los dos archivos de entorno locales y los secretos técnicos de una instalación nueva. Inicia PostgreSQL, Redis, FastAPI y la webapp. Usa `make up-observability` para incluir Collector, Prometheus, Loki, Tempo y Grafana.

## Instalar en escritorio

Abre Nexo Clientes desde su dirección HTTPS o desde `http://localhost:3000` en el equipo donde se ejecuta el portal. En Chrome o Edge, elige **Instalar Nexo Clientes** en la barra de direcciones o en el menú del navegador. En Safari compatible para macOS, usa **Archivo → Añadir al Dock**. El acceso instalado abre el portal en su propia ventana. [Instalación en escritorio](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Making_PWAs_installable#browser_support)

La sesión y las operaciones de clientes requieren conexión. Cuando se pierde la red, la app instalada muestra una pantalla local con una acción para intentar la navegación otra vez. El service worker conserva los controles de acceso del servidor y deja las respuestas de API fuera de Cache Storage.


## Comandos

Ejecuta los comandos `make` desde la raíz. Las compilaciones iniciales requieren acceso a registros de contenedores y paquetes. La columna de evidencia distingue los controles ejecutados en Docker de los comandos revisados por inspección.

| Comando | Requisitos y efectos | Evidencia |
| --- | --- | --- |
| `make help`, `make status`, `make logs` | Muestran ayuda, estado de Compose o logs en seguimiento. Estado y logs requieren Docker. | Inspección estática. |
| `make up` | Configura el entorno, aplica Alembic en un contenedor temporal antes de servir tráfico. Al terminar quedan PostgreSQL, Redis, FastAPI y la webapp. Si la observabilidad estaba activa, retira sus contenedores y conserva sus volúmenes. | Arranque sin credenciales verificado. |
| `make down` | Detiene el conjunto Compose y conserva volúmenes. | Ciclo de reinicio registrado en E2E. |
| `make reset` | Borra contenedores, redes, volúmenes e imágenes locales de Compose del portal y ejecuta `make up`. Se pierden las cuentas, los clientes y la telemetría almacenada. Los archivos `.env` se conservan. | Restablecimiento en un proyecto Compose aislado. |
| `make migrate`, `make reset-password` | Con entorno local configurado aplican Alembic o cambian la contraseña de forma explícita. | Migraciones y cambio de contraseña registrados. |
| `make lint`, `make typecheck`, `make build-check` | Construyen imágenes de calidad y comprueban formato, tipos y compilación. | Ejecutados en la puerta registrada. |
| `make quality-architecture`, `make quality-duplicates`, `make quality-dead` | Comprueban capas, ciclos, duplicación y código muerto mediante imágenes de calidad. | Ejecutados en la puerta registrada. |
| `make quality-dependencies`, `make quality-security` | Consultan registros de paquetes y comprueban locks, metadatos y vulnerabilidades. | Ejecutados en la puerta registrada. |
| `make test`, `make smoke`, `make e2e` | Pruebas de backend y unitarias con configuración local, smoke con servicios activos y navegador en un proyecto Compose temporal, respectivamente. E2E limpia su propio entorno. | 11 pruebas de backend, 5 de Vitest, smoke y 13 de Playwright registrados. |
| `make quality-ui`, `make quality-accessibility`, `make test-responsive`, `make test-visual` | Usan Playwright en un entorno temporal. La comparación visual requiere las referencias versionadas. | Lógica incluida en la ejecución E2E registrada. Recetas individuales inspeccionadas. |
| `make observability-check` | Requiere portal y observabilidad activos en un entorno autorizado para interrupciones. Consulta las tres señales, evalúa alertas y detiene y restaura el Collector. | Correlación, alertas y continuidad registradas. |
| `make quality` | Ejecuta la puerta completa de publicación local tras `make up-observability`. Requiere acceso a los registros de dependencias. | Ejecución previa satisfactoria en Docker local. |

## Contratos, experiencia y estado observado

El [contrato HTTP](backend/README.md#seguridad-y-contrato-http-vigente) usa una envoltura común para identidad y clientes. El directorio filtra y busca por nombre o correo en PostgreSQL y pagina en grupos de 25, 50, 75 o 100 registros. OAuth2, OpenAPI, las comprobaciones de salud y los WebSockets conservan sus protocolos. Consulta [la aceptación manual pendiente](docs/quality.md#aceptación-manual-y-datos-de-campo).

El [sistema visual](docs/design.md) usa Candara local, controles propios y un Directorio con acciones por fila. El diseño responde a una matriz de diez tamaños CSS, con evidencia previa en Chromium, Firefox y WebKit emulados. Los dispositivos físicos y una evaluación integral de conformidad WCAG quedan sin verificar.

La [canalización de observabilidad](docs/observability.md) conecta OpenTelemetry con Collector, Prometheus, Loki, Tempo y Grafana. El dashboard aprovisionado permite investigar solicitudes por `trace_id`. La evidencia previa incluye señales recibidas y continuidad ante caída del Collector.

| Requisito | Implementación observada | Evidencia |
| --- | --- | --- |
| Alta, listado, filtro de estado, detalle y cambio de estado | Implementado en API, BFF y UI. | Integración PostgreSQL y E2E registrados. |
| JWT, sesión privada, cuotas y WebSocket | Implementado. OAuth2 distingue credenciales inválidas de expiración de sesión. La idempotencia de mutaciones queda pendiente. | Pruebas de JWT, cuota, origen y actualización entre pestañas registradas. |
| Contrato uniforme y cliente HTTP | FastAPI y BFF comparten una envoltura. El cliente valida respuestas y cancela consultas de directorio obsoletas. | Smoke de contrato con OpenAPI y pruebas de integración. |
| Paginación, búsqueda global e índices | Paginación y búsqueda ejecutadas en PostgreSQL. La migración garantiza unicidad de correo normalizado. | Migración y consulta inspeccionadas. Sin mediciones de rendimiento. |
| Componentes y tipografía | Candara local, tabla, selector, radios, estados, paginador, tamaño de página y acciones por fila. | 9 casos de UI registrados en macOS entre tres motores, y 3 referencias visuales comparadas en Docker. |
| Arranque, persistencia y observabilidad | Implementado en Compose. Los dashboards se aprovisionan al arrancar y las señales llegan a destinos consultables. | Se registraron arranque, reinicio, rotación de contraseña, correlación y continuidad con el Collector detenido. |

Más detalle en la [matriz de calidad](docs/quality.md). Esta revisión usa evidencia previa y comprobación documental.


## Configuración y verificación

Los archivos activos son `backend/.env` y `frontend/.env`. El entorno del proceso tiene precedencia sobre el archivo propio, seguido de los valores predeterminados del esquema. El wrapper [compose.py](scripts/compose.py) resuelve las rutas absolutas y Compose proyecta las variables a cada servicio. El archivo anterior en la raíz se migra por nombre durante `make up`. Si hay un conflicto de valores, el comando se detiene e identifica la clave. Ajusta la configuración local conservando las credenciales del volumen de PostgreSQL y la clave JWT vigentes. Consulta los inventarios de [backend](backend/README.md#configuración) y [frontend](frontend/README.md#configuración).

| Comando | Cobertura |
| --- | --- |
| `make quality-env` | ShellCheck, archivos dotenv, propiedad de claves, proyección de Compose, migración y persistencia de valores. |
| `make lint-frontend` | ESLint con análisis de tipos y cero advertencias, además de formato Prettier. |
| `make typecheck` | Mypy estricto, Svelte Check y TypeScript, incluidas herramientas y pruebas. |
| `make quality` | Estilo, tipos, compilación, arquitectura, dependencias, seguridad, pruebas, smoke, observabilidad y navegador. |

La validación aislada usa `PORTAL_ISOLATED=1` e inyecta valores sintéticos mediante el proceso. Las pruebas de navegador crean un proyecto Compose temporal con sus propios volúmenes. La compilación de imágenes puede ejecutarse sin archivos locales ni credenciales de la aplicación.

## Interacción y calidad de UX

El directorio pagina y busca en el servidor. El cambio de estado solicita confirmación y el layout comparte un host para preguntas y errores. **make quality-ux** verifica la política de diálogos. **make quality-responsive** ejecuta la matriz de tamaños y **make quality-observability** verifica señales y continuidad. Consulta [la arquitectura de interacción](docs/architecture.md#interacción-y-diálogos) y [la telemetría](docs/observability.md).
