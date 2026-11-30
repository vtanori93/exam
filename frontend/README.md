# Frontend y BFF

<!-- locale: es-MX -->

SvelteKit sirve el panel y el BFF en el mismo origen. Desde el directorio se puede registrar un cliente, buscar por nombre o correo, filtrar por estado y consultar o cambiar el estado de un cliente. Las versiones exactas están en [package.json](package.json) y [package-lock.json](package-lock.json).

## Entrada, módulos y rutas

[El layout raíz](src/routes/+layout.svelte) carga los estilos, Candara y la instrumentación del navegador. [`server.ts`](server.ts) añade el upgrade WebSocket al servidor generado por adapter-node. [El hook de SvelteKit](src/hooks.server.ts) instrumenta solicitudes y verifica identidad para el grupo protegido y el login. [El guard](src/lib/modules/auth/presentation/guard.server.ts) controla la navegación protegida. Los módulos de [clientes](src/lib/modules/customers/) y [autenticación](src/lib/modules/auth/) separan dominio, comandos y consultas, adaptadores y presentación. Las rutas de servidor y los módulos de [`lib/server`](src/lib/server/) componen el BFF.

| Ruta                                                                                                                          | Implementación y comportamiento                                                                                             |
| ----------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `/login`                                                                                                                      | [Página y acción](src/routes/login/) con credenciales y establecimiento de sesión.                                          |
| `/`, `/customers/new`, `/customers/{customer_id}` y `/customers/{customer_id}/edit`                                           | [Grupo protegido](src/routes/%28protected%29/) con directorio, alta, detalle y cambio de estado.                            |
| `/components`                                                                                                                 | [Redirección protegida](src/routes/%28protected%29/components/+page.server.ts) al Directorio.                               |
| `/profile`                                                                                                                    | [Perfil protegido](src/routes/%28protected%29/profile/) con cuenta activa, idioma y cierre de sesión.                       |
| `POST /logout`                                                                                                                | [Endpoint](src/routes/logout/) que valida el origen y elimina la cookie.                                                    |
| `GET /api/customers`, `POST /api/customers`, `GET /api/customers/{customer_id}` y `PATCH /api/customers/{customer_id}/status` | [Rutas de clientes](src/routes/api/customers/) que reenvían las operaciones a FastAPI.                                      |
| `/api/auth/token`, `/api/auth/me` y `/api/health`                                                                             | [Rutas del BFF](src/routes/api/) para token OAuth2, identidad y salud.                                                      |
| `/docs` y `/api/openapi.json`                                                                                                 | Explorador Swagger y [adaptación de OpenAPI](src/lib/server/openapi.ts).                                                    |
| WebSocket `/api/customers/events`                                                                                             | [Servidor Node](server.ts) verifica origen y abre el canal con FastAPI usando Bearer.                                       |
| `POST /api/telemetry`                                                                                                         | [Operación exclusiva del BFF](src/routes/api/telemetry/) con origen, tamaño, frecuencia, campos permitidos y respuesta 204. |

```mermaid
sequenceDiagram
  participant Browser as Navegador
  participant BFF as SvelteKit BFF
  participant API as FastAPI
  Browser->>BFF: POST login
  BFF->>API: POST /auth/token
  API-->>BFF: JWT
  BFF-->>Browser: Cookie HttpOnly
  Browser->>BFF: GET /api/customers
  BFF->>API: GET /customers con Bearer
  API-->>BFF: Lista JSON
  BFF-->>Browser: Estado y cuerpo de la API
```

`FRONTEND_API_URL` es una variable privada de servidor. El valor de Compose es `http://backend:8000`. El JWT de sesión se conserva en una cookie `HttpOnly` con `SameSite=Lax` y `Secure` si la URL es HTTPS. El dashboard no serializa el JWT al HTML ni lo guarda en almacenamiento JavaScript. El BFF agrega Bearer al llamar a FastAPI y exige origen y tipo de contenido en escrituras. Una página protegida redirige a login cuando falta sesión. Las rutas JSON protegidas devuelven 401. Eliminar la cookie no revoca el JWT emitido. El panel usa el tiempo restante del JWT validado por FastAPI para volver al inicio de sesión al vencer, incluso si no hay interacción. Al reactivar una pestaña, comprueba el vencimiento y el servidor limpia las cookies de la sesión. El temporizador del navegador recibe solo la duración restante.

## Cliente HTTP y escenarios

[`customerApi`](src/lib/modules/customers/infrastructure/http.ts) y [`sessionPort`](src/lib/modules/auth/infrastructure/session.server.ts) son adaptadores tipados con [`readResponse<T>`](src/lib/shared/problem.ts) y `RequestProblem` compartidos. Los adaptadores validan las respuestas JSON en ejecución y representan éxito y error como una unión discriminada. Smoke compara la estructura de los modelos de clientes, sesión y errores con el OpenAPI de FastAPI y del BFF. El [transporte del BFF](src/lib/server/backend.ts) usa un timeout de cinco segundos, propaga `traceparent` y produce 503 por indisponibilidad y 504 por timeout. [El reenvío](src/lib/server/bff.ts) conserva estado, cuerpo, `Content-Type`, `Retry-After` y `WWW-Authenticate`.

En esta matriz, **estática** significa que el comportamiento se leyó en código. **Registrada** refiere a evidencia previa en las [pruebas del dashboard](tests/e2e/dashboard.spec.ts) o la puerta de calidad, no a una ejecución de esta revisión.

| Escenario                       | Módulo y presentación                                                                                                                                                                        | Implementación y evidencia                                                                                                                                                                                                                           |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Éxito y vacío                   | [Adaptador](src/lib/modules/customers/infrastructure/http.ts), [directorio](src/routes/%28protected%29/+page.svelte) y [tabla](src/lib/modules/customers/presentation/CustomerTable.svelte)  | Objetos validados en ejecución, tabla y estados de vacío y sin coincidencias. E2E registrada. Metadatos pendientes.                                                                                                                                  |
| 401                             | [Guard](src/lib/modules/auth/presentation/guard.server.ts), [acción de login](src/routes/login/+page.server.ts) y [acciones BFF](src/lib/server/action.ts)                                   | Login fallido presenta el error. Sesión vencida lleva a login y se elimina la cookie rechazada cuando corresponde. OAuth2 usa `invalid_grant` para credenciales inválidas. El login muestra un aviso si recibe la redirección de una sesión vencida. |
| 403                             | [Reenvío](src/lib/server/bff.ts) y [errores de formulario](src/lib/server/action.ts)                                                                                                         | Rechazo por origen o servicio, sin logout automático por ese estado. Rechazo de origen registrado. Vista de acceso denegado compartida pendiente.                                                                                                    |
| 404                             | [Carga de detalle](src/routes/%28protected%29/customers/%5Bcustomer_id%5D/+layout.server.ts) y [pantalla de error](src/routes/+error.svelte)                                                 | El detalle usa el estado HTTP y el mensaje del servicio. Distinción central entre recurso y configuración pendiente. Estática.                                                                                                                       |
| 409 y 422                       | [Lector de errores](src/lib/shared/problem.ts), [acción](src/lib/server/action.ts), [alta](src/routes/%28protected%29/customers/new/+page.svelte) y [campo](src/lib/shared/TextField.svelte) | El diálogo de alta muestra los detalles por campo, incluido correo duplicado. Cada detalle se asocia al campo para lectores de pantalla. Contrato actual inspeccionado y pruebas de API registradas.                                                 |
| 429                             | [Reenvío](src/lib/server/bff.ts) y [login](src/routes/login/+page.server.ts)                                                                                                                 | El BFF conserva `Retry-After`. Los formularios y el directorio comunican la espera y bloquean nuevos envíos durante el plazo.                                                                                                                        |
| 5xx, timeout o desconexión      | [Transporte](src/lib/server/backend.ts), [lector](src/lib/shared/problem.ts) y [directorio](src/routes/%28protected%29/+page.svelte)                                                         | 503/504 seguros para la llamada del BFF. El directorio permite reintentar manualmente. Error de listado registrado, política general de reintentos pendiente.                                                                                        |
| No JSON o esquema inválido      | [Lector de errores](src/lib/shared/problem.ts)                                                                                                                                               | En un error HTTP no JSON usa un mensaje genérico. Un éxito con JSON inválido o esquema inesperado se traduce en un problema 502.                                                                                                                     |
| Cancelación y respuesta antigua | [Directorio](src/routes/%28protected%29/+page.svelte) y [eventos](src/lib/modules/customers/infrastructure/events.ts)                                                                        | Control parcial por versión en la actualización de fondo. La cancelación de solicitudes obsoletas y la normalización de abortos quedan pendientes. Estática.                                                                                         |

El servidor filtra, busca y pagina el directorio. El aviso WebSocket reconsulta los criterios activos. El selector admite 25, 50, 75 o 100 clientes. La mejora progresiva de formularios evita envíos repetidos y solicita confirmación antes de cambiar un estado. El alta pide confirmar el nombre y el correo y redirige al Directorio tras registrar al cliente. La columna Cambiar estado reutiliza la acción del formulario de edición y actualiza el listado con los criterios vigentes.

## Diseño, accesibilidad y respuestas visuales

[Los tokens](src/lib/shared/presentation/tokens.css) y [estilos](src/routes/app.css) definen tipografía, foco, estados, movimiento y distribución. El [Directorio](src/routes/%28protected%29/+page.svelte) contiene los controles de cambio de estado por fila y muestra los resultados mediante [diálogos compartidos](src/lib/shared/dialog/DialogHost.svelte). Los campos de texto, selectores, paginador y navegación usan Material Symbols Outlined de Google. La webapp sirve un subconjunto WOFF2 local y incluye su [licencia Apache 2.0](src/lib/shared/presentation/fonts/MaterialSymbols-LICENSE.txt). [Guía de Material Symbols](https://developers.google.com/fonts/docs/material_symbols) El botón de contraseña muestra un ojo o un ojo tachado según el estado del campo y conserva las etiquetas accesibles Mostrar contraseña y Ocultar contraseña. El selector de estado del listado tiene lista propia, navegación por flechas, Escape y respaldo select nativo antes de la hidratación. La página de edición de estado usa radios con HTML semántico. No hay calendario ni edición de `created_at`. La [tabla](src/lib/modules/customers/presentation/CustomerTable.svelte) está en una región desplazable con teclado en vistas angostas.

Candara se sirve desde los archivos TTF locales en pesos 400 y 700. El layout precarga Candara Regular y la hoja de estilos usa `font-display: swap`. Consulta la [guía visual](../docs/design.md).

[Las funciones de presentación](src/lib/modules/customers/presentation/format.ts) formatean estados y fechas con `es-MX` y `America/Mexico_City`, como alternativa a pipes. El detalle se divide por ruta. Swagger se importa de forma diferida en [su página](src/routes/docs/+page.svelte) y [el verificador de build](tools/verify-build.ts) comprueba el fragmento separado.

| Cobertura              | Implementación y evidencia                                                                                                                                                                                                                                                                   |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tamaños CSS            | [Pruebas](tests/e2e/ui.spec.ts) con 320×568, 360×800, 390×844, 430×932, 768×1024, 820×1180, 1024×768, 1280×800, 1440×900 y 1920×1080. Matriz registrada en Chromium, Firefox y WebKit de Playwright en macOS.                                                                                |
| Accesibilidad y visual | Teclado, Escape, retorno de foco, ampliación de texto al 125 %, axe-core, Candara local y [tres referencias PNG](tests/visual-baselines/) comparadas en Chromium Linux. Evidencia previa de emulación; dispositivos físicos, teclado virtual real y conformidad WCAG integral sin verificar. |
| Evolución pendiente    | Paginador y selector de tamaño ligados a metadatos, cancelación del listado y validación completa del contrato. Sin pruebas de resultado porque las funciones están pendientes.                                                                                                              |

## Swagger, observabilidad y ejecución

Swagger cambia `servers` a `/api` y apunta la emisión a `/api/auth/token`. Mantiene la autorización en memoria y separada de la cookie del dashboard. [Playwright](tests/e2e/dashboard.spec.ts) cubre **Authorize** y **Try it out** en ambos exploradores. El [contrato vigente y el objetivo](../backend/README.md#seguridad-y-contrato-http-vigente) explican la diferencia de formatos.

[La instrumentación del navegador](src/lib/shared/presentation/browser-telemetry.ts) reporta clases de error y mediciones limitadas de LCP, CLS e INP. El receptor admite eventos del mismo origen, limita el cuerpo a 512 bytes y aplica una cuota por proceso. Excluye mensajes de excepción y valores arbitrarios. Los eventos aceptados llegan a OpenTelemetry dentro del BFF. Para investigar una solicitud, filtra Loki por servicio y `trace_id`, abre ese valor en Tempo y revisa las métricas asociadas al servicio en Prometheus mediante Grafana. Consulta [transporte, muestreo, retención y acceso operativo](../docs/observability.md). Se registraron un evento real del navegador y consultas de las tres señales. El portal permaneció disponible con el Collector detenido durante una comprobación previa.

El flujo operativo usa `make up` desde la [raíz](../README.md#primer-arranque) y [Dockerfile](Dockerfile) inicia el servidor Node. `npm run dev` está declarado en [package.json](package.json) para ejecutarse desde `frontend` con dependencias instaladas y FastAPI alcanzable. Ese modo Vite no inicia el servidor Node de producción con el upgrade propio y quedó sin verificar aquí. Para calidad y pruebas usa los [comandos de la raíz](../README.md#comandos).

## Configuración

[env.ts](src/env.ts) declara las variables privadas de SvelteKit y [configuration.ts](src/configuration.ts) concentra sus validadores. [node-configuration.ts](node-configuration.ts) lee `frontend/.env` desde una ruta fija y adapta el origen, host y puerto al arranque de adapter-node. El proceso tiene precedencia sobre el archivo y después se aplican los valores predeterminados. Las claves públicas autorizadas actualmente son cero. El aprovisionamiento local toma los parámetros del frontend de [scripts/environment.py](../scripts/environment.py).

| Clave                                     | Tipo y obligatoriedad                             | Consumidor y visibilidad                |
| ----------------------------------------- | ------------------------------------------------- | --------------------------------------- |
| `FRONTEND_PORT`                           | Puerto publicado con valor predeterminado         | Compose.                                |
| `FRONTEND_ORIGIN`                         | Origen HTTP(S) con valor predeterminado           | Validaciones y adaptador Node. Privada. |
| `FRONTEND_API_URL`                        | URL HTTP(S) con valor predeterminado              | Transporte BFF y WebSocket. Privada.    |
| `FRONTEND_API_TIMEOUT_MS`                 | Entero de 1 a 60000 con valor predeterminado      | Transporte BFF. Privada.                |
| `FRONTEND_HOST`, `FRONTEND_INTERNAL_PORT` | Host y puerto con valores predeterminados         | Servidor Node. Privadas.                |
| `FRONTEND_COOKIE_SECURE`                  | `auto` o `always` con valor predeterminado `auto` | Cookie del BFF. Privada.                |

`make lint-frontend` sincroniza los contratos generados y pasa ESLint con información de tipos y Prettier. `make typecheck` revisa componentes, rutas, pruebas, scripts y configuraciones propias. La compilación permite un entorno sin credenciales y el servidor compilado recibe su configuración al ejecutarse.
