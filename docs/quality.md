# Calidad y aceptación

Ejecuta `make up-observability`, crea la cuenta de soporte con `./scripts/create_user.py` y ejecuta `make quality`. El alta local usa el archivo privado `.support-password`. GitHub Actions prepara un entorno aislado y crea su propia cuenta con `--email` y `--password-file`. Cada verificación propaga su código de salida.

[backend/tools](../backend/tools/) contiene los controles en Python de arquitectura y dependencias, la lista de Vulture y la prueba de arranque. [frontend/tools](../frontend/tools/) contiene las configuraciones de calidad del frontend y sus verificaciones de navegador, interfaz y observabilidad. [scripts/check_environment.py](../scripts/check_environment.py) comprueba el contrato de entorno compartido por Compose y ambos proyectos.

| Control | Alcance |
| --- | --- |
| Estilo y tipos | Ruff, formato y mypy estricto en Python. ESLint, Prettier y svelte-check con TypeScript estricto en el frontend. Dominio y aplicación se comprueban además con un conjunto de bibliotecas sin DOM ni tipos de Node. |
| Compilación | Importación y OpenAPI real de FastAPI. Compilación SSR y cliente con adaptador Node y comprobación del fragmento diferido de Swagger. |
| Duplicación | jscpd analiza `backend/src` y `frontend/src` con cero clones y umbral global 0 %. Bloques mínimos de seis líneas y 60 tokens. Las pruebas, migraciones y herramientas quedan fuera de este control para preservar la legibilidad de fixtures, casos de aceptación y revisiones históricas. |
| Arquitectura | AST de Python y preprocesador de TypeScript sobre archivos y scripts Svelte. Incluye imports de tipos y rutas relativas y `#lib`. Identifica dependencias de capas, cruces de módulos y ciclos. Los imports con nombre calculado en ejecución y los módulos generados por el framework quedan fuera del análisis. |
| Código muerto | Vulture con confianza mínima de 60 en `src` y una lista de referencias específicas para rutas, handlers, validadores y campos que descubren FastAPI y Pydantic en ejecución. Knip usa las rutas del framework como entradas y analiza archivos, exportaciones y dependencias. Los resultados se limitan a referencias detectables. |
| Metadatos | Comprueba que uv y npm acepten sus lockfiles y consulta las versiones exactas de todas las dependencias registradas, incluso dev y opcionales fijadas. Verifica `deprecated` en npm, archivos `yanked` y el clasificador de inactividad de PyPI. Un error de consulta devuelve «sin verificar» y provoca fallo. PyPI carece de un indicador universal de deprecación, por lo que la revisión de avisos explícitos sigue siendo parte del mantenimiento. |
| Avisos de API | Pytest convierte advertencias emitidas durante las pruebas en errores. Las herramientas Node en Docker usan `--throw-deprecation` para advertencias de Node. Los diagnósticos del compilador y de lint complementan estas señales. |
| Vulnerabilidades | pip-audit falla ante cualquier hallazgo o dependencia sin auditar y usa todas las versiones de PyPI del lockfile, más uv de construcción. npm audit incluye dependencias de desarrollo y falla desde severidad baja. Los auditores dependen de sus registros de avisos y del acceso a red. |
| Versiones nuevas | `npm outdated` y la información oficial de PyPI sirven para mantenimiento. Una versión posterior se evalúa por separado de deprecaciones y vulnerabilidades. |

## GitFlow y GitHub Actions

El [flujo Calidad](../.github/workflows/quality.yaml) aplica los mismos objetivos de Make en un proyecto Compose aislado con credenciales sintéticas. Ejecuta todos los controles independientes aunque uno falle y conserva el código de error del conjunto.

| Rama o evento | Validación |
| --- | --- |
| `feature/*` | El push ejecuta calidad. El pull request de integración normalmente apunta a `develop`. |
| `develop` | El push y los pull requests de integración ejecutan calidad. |
| `release/*` | Los pushes y pull requests de preparación ejecutan calidad. Integra la entrega en `master` y sincroniza `develop`. |
| `hotfix/*` | Los pushes y pull requests de corrección ejecutan calidad. Integra la corrección en `master` y sincroniza `develop`. |
| `master` | Destino final de integración. El push, los pull requests y la cola de fusión ejecutan calidad. |
| `main` | Ejecuta calidad para las ramas existentes durante la transición. |

[Las reglas de publicación](../AGENTS.md#gitflow-commits-y-publicación-obligatorios) exigen aprobar la puerta local antes del push, aprobar Actions en la rama antes de abrir el PR y aprobar los checks del PR antes de fusionar. Configura `quality` como check obligatorio en las reglas de protección de las ramas de integración. GitHub permite lanzar el flujo manualmente desde **Actions**. [Eventos de GitHub Actions](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows)

## Convenciones y rendimiento

`make quality-source` ejecuta los comprobadores de tipos estrictos y verifica que los README de los proyectos declaren `es-MX`. Los analizadores revisan identificadores de Python y TypeScript en la aplicación, las pruebas y las herramientas, además de los bloques de script de Svelte y las migraciones de Python. Aplican un alfabeto ASCII y un vocabulario de términos comunes en español. Python también revisa los docstrings. Las literales de interfaz y las claves de traducción conservan su idioma. Las reglas léxicas detectan infracciones concretas y la revisión editorial valida el español de México y el inglés de Estados Unidos.

`make quality-performance` ejecuta el presupuesto de JavaScript comprimido y comprueba que Swagger cargue de forma diferida. En PostgreSQL, crea una tabla temporal con el esquema e índices desplegados y 50 mil clientes sintéticos. Ejecuta el repositorio real y comprueba con `EXPLAIN (ANALYZE, BUFFERS)` que la paginación, los conteos total y por estado y una búsqueda selectiva usen los índices previstos y respeten los presupuestos de bloques locales. Los límites de bloques evitan depender de tiempos de reloj. El control mide el listado y el tamaño de compilación en escenarios reproducibles.

## Cobertura de pruebas

`make test` ejecuta las suites. `make coverage` mide ambos proyectos y exige 100 % como parte de `make quality`. Los objetivos `make test-backend-coverage` y `make test-frontend-coverage` muestran cada reporte por separado.

Vitest combina en un solo reporte el renderizado y las rutas probadas en Node con las interacciones de Svelte ejercitadas en Chromium. La puerta exige 100 % de líneas, funciones, sentencias y ramas del frontend. La imagen de calidad instala Chromium. Las pruebas integrales de Playwright verifican el portal con los servicios activos.

Pytest mide sentencias y ramas en el paquete `backend`, con sus pruebas unitarias y de integración. Vitest mide líneas, sentencias, funciones y ramas del código TypeScript y Svelte en `frontend/src`. Las declaraciones de tipos de TypeScript carecen de código ejecutable. Ambos reportes muestran los archivos y líneas pendientes.

## Matriz

| Requerimiento | Implementación | Verificación |
| --- | --- | --- |
| Alta, normalización, unicidad, detalle, filtro y estado | `backend/src/backend/modules/customers`, migración inicial y BFF | Pruebas PostgreSQL, carrera sincronizada y flujo Chromium. |
| JWT y cuenta activa | Módulo `auth`, Argon2id y usuarios PostgreSQL | Credenciales correctas e incorrectas, claims, firma alterada, expiración y cuenta inactiva. |
| Actualizaciones en tiempo real | WebSocket privado en FastAPI, Redis Pub/Sub y upgrade del BFF | Playwright verifica alta y cambio de estado entre dos pestañas, y comprueba el rechazo de sesiones inválidas, conexiones sin sesión y orígenes externos. |
| Cuotas de inicio de sesión | Redis y puerto de autenticación en FastAPI | Pytest lanza intentos concurrentes con variantes del usuario. Playwright comparte el límite entre FastAPI y BFF y verifica 429 y `Retry-After`. |
| Arranque, cuenta y persistencia | `scripts/operate.py`, migración, volumen y healthchecks | `backend/tools/test_bootstrap.py` verifica el arranque sin credenciales, el alta independiente por correo, el rechazo de contraseñas inválidas y cuentas duplicadas y la persistencia de Argon2id. E2E reinicia y valida cuenta, configuración y cliente. E2E también cambia la contraseña y valida el ID y las credenciales. CI arranca mediante modo no interactivo. |
| Guards, cookies y BFF protegido | Hook, guards de página y rutas `/api` | Rechazo sin sesión, cookie con un JWT firmado y vencido, redirección, rechazo de origen, cierre de sesión y ausencia del JWT en almacenamiento y HTML. |
| UI, formularios, formato y estados | Acciones, componentes compartidos y funciones `formatDate` y `formatStatus` | Vitest y Chromium con resolución móvil, alta, búsqueda, filtro, detalle, cambio de estado manejo de carga y error y envío nativo con JavaScript desactivado. |
| Instalación de escritorio | Manifiesto en modo independiente y service worker de navegación | Chromium comprueba los requisitos de instalación, la pantalla sin red, el alcance y la recuperación. |
| Swagger doble | FastAPI y especificación adaptada con servidor `/api` | Smoke compara contratos, Vitest valida la ruta OAuth2 y Playwright autoriza y ejecuta una operación en cada interfaz. |
| Capas, CQRS, tipos y dependencias | Puertos, módulos, lockfiles y Makefile | Puerta de calidad y cuatro pruebas del detector de dependencias. |

## Interfaz y observabilidad

La puerta global ejecuta Playwright con la matriz responsive, axe-core, tres referencias visuales y verificación de la telemetría del navegador. También ejecuta `make observability-check` sobre el conjunto principal. Consulta las decisiones y los límites declarados. [Diseño](design.md) · [Observabilidad](observability.md) La prueba de la PWA habilita el service worker para verificar el flujo real. Las demás pruebas de navegador lo bloquean en sus contextos aislados para que las simulaciones de red lleguen de forma determinista a Playwright.

| Requisito | Implementación | Verificación |
| --- | --- | --- |
| Candara local y componentes | TTF locales, tokens, selector accesible, radios y catálogo | Carga de fuente local, teclado, axe-core y comparación visual. |
| Responsive | Distribución fluida, tabla contenida y paneles adaptables | Diez tamaños CSS y flujos de cambio de estado en tres grupos. |
| Correlación, privacidad y alertas | SDK de BFF y Python, instrumentación SQL, OTLP, Prometheus, Loki, Tempo y Grafana | Consultas directas a destinos, evento de navegador en Playwright, evaluación con promtool y detención controlada del Collector. |

El verificador de compilación limita a 120 KiB gzip la unión de los archivos JavaScript alcanzables desde las entradas estáticas del cliente. Cuenta cada archivo una vez, comprime con nivel 9 y conserva Swagger en carga diferida. El presupuesto mide bytes reproducibles de compilación. Las mediciones de latencia e interacción en campo se evalúan por separado.

## Aceptación manual y datos de campo

Usa un entorno aislado con cuentas y clientes ficticios. Registra cada sesión con folio anónimo, fecha, versión del portal, equipo real, sistema, navegador, tecnología de asistencia, orientación y resultado. Adjunta evidencia sin credenciales ni datos personales. La evidencia automática se registra en una fila distinta de la prueba humana.

| Configuración física pendiente | Recorrido y criterio |
| --- | --- |
| iPhone con Safari, VoiceOver y teclado virtual | Iniciar sesión, buscar, elegir el tamaño de página y actualizar un cliente. Confirmar que se anuncian etiquetas, errores y diálogo, que se recupera el foco y que el teclado permite enviar y cerrar. |
| Android con Chrome, TalkBack y teclado virtual | Repetir el recorrido en vertical y horizontal. Provocar una validación, abrir el selector y regresar del detalle. Confirmar acceso a todos los controles al abrir y cerrar el teclado. |
| iPadOS con Safari y tableta Android | Usar tacto y teclado externo en ambas orientaciones. Probar paginación, confirmación y recuperación tras una sesión vencida sin pérdida de acceso. |
| Escritorio con tecnología de asistencia | Probar NVDA con Firefox o VoiceOver con Safari mediante teclado. Revisar lectura por encabezados, tabla, primer error, anuncio de estado y retorno de foco. |

Para sesiones con participantes, presenta el objetivo de cada tarea sin explicar pasos ni señalar controles. Registra tiempo, resultado, dudas, retrocesos y ayudas. Repite el recorrido tras corregir cualquier bloqueo. Estado inicial de estas filas: pendiente de participantes y dispositivos físicos autorizados.

Ejecuta `make quality-zoom` para repetir la prueba en una sesión aislada. La prueba Playwright de zoom establece el factor de la pestaña de Chromium, verifica el factor y comprueba el reflujo real en el acceso y el directorio. Contrasta esa evidencia con las pruebas manuales de navegador y tecnología de asistencia.
