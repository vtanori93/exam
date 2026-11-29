# Observabilidad

`make up-observability` inicia primero el portal y después el conjunto de observabilidad. Los servicios de negocio mantienen su propia comprobación de salud. El comando informa el estado degradado si los destinos de observabilidad fallan durante el arranque.

Grafana se publica solo en loopback, por defecto en `http://localhost:3001/d/customer-portal`. El usuario operativo es `operator`. La primera ejecución genera `INFRA_GRAFANA_PASSWORD` en el archivo local `backend/.env` con permisos 600. Consulta ese archivo directamente para iniciar sesión. La cuenta es independiente de la del portal. Para rotar su contraseña usa la administración autenticada de Grafana y actualiza de manera coordinada el secreto de aprovisionamiento.

## Canalización

| Señal | Transporte y consulta |
| --- | --- |
| Trazas | BFF y FastAPI exportan OTLP/HTTP al Collector, que reenvía a Tempo. Los eventos de SQLAlchemy registran duración y resultado de PostgreSQL bajo la traza HTTP. |
| Métricas | Los SDK exportan contadores e histogramas al Collector. Su exportador Prometheus expone un destino de scraping interno. |
| Registros | Los SDK envían registros JSON en OTLP/HTTP al Collector, que los ingresa por el endpoint OTLP de Loki. Los registros llevan contexto de traza cuando está activo. |
| Navegador | `POST /api/telemetry` admite eventos de error y valores de LCP, CLS e INP del mismo origen. El esquema limita el cuerpo a 512 bytes. El BFF aplica 120 solicitudes por minuto por proceso en tres cuotas por tipo y el navegador envía hasta 32 eventos por carga. Se muestrea uno de cada cinco usuarios para vitales. La automatización se reporta como laboratorio. |

Las aplicaciones instrumentan explícitamente las operaciones permitidas. Los nombres de ruta se parametrizan. No se exportan sentencias SQL, parámetros, mensajes de JavaScript, identificadores de cliente, credenciales ni cuerpos de solicitud. La propagación W3C utiliza `traceparent`. La instrumentación captura tiempos y clase de respuesta, incluidas credenciales rechazadas, timeouts del cliente del BFF y fallas de PostgreSQL.

Las colas de trazas y logs en los SDK tienen 512 entradas. Se exportan por lotes con timeout de dos segundos. El Collector usa límites de memoria, tamaño de lote, colas y reintentos acotados. Los almacenes retienen 72 horas. Prometheus tiene además un límite de 512 MB. Los registros del motor Docker para las aplicaciones se rotan en tres archivos de 10 MB. Compose conserva los volúmenes cuando se ejecuta `make down`.

[OpenTelemetry JavaScript](https://opentelemetry.io/docs/languages/js/) · [Collector](https://opentelemetry.io/docs/collector/configuration/) · [OTLP a Loki](https://grafana.com/docs/loki/latest/send-data/otel/) · [Aprovisionamiento de Grafana](https://grafana.com/docs/grafana/latest/administration/provisioning/)

## Investigación operativa

Abre el dashboard **Operación del portal de clientes** en Grafana. Consulta salud, tráfico, latencia, errores, dependencia de PostgreSQL y separación de muestras de navegador. En Loki, filtra por servicio y `trace_id`. Abre la traza en Tempo con ese mismo valor para seguir la llamada del navegador al BFF, la solicitud a FastAPI y el acceso a datos.

Prometheus evalúa reglas de indisponibilidad, respuestas 5xx sostenidas y latencia p95 elevada. `promtool` prueba los umbrales y las ventanas. Las reglas quedan activas en Prometheus y la entrega a destinos externos queda fuera del entorno local.

`make observability-check` consulta métricas antes y después de una solicitud real, busca una traza correlacionada BFF/API/SQL, verifica registros en Loki, comprueba que un marcador sintético sensible esté ausente y exige el dashboard aprovisionado. También envía un evento de laboratorio. Playwright comprueba por separado el envío de un error de JavaScript desde el navegador. La comprobación detiene temporalmente el Collector, valida disponible el portal y reactiva el Collector con una trampa de salida.

Variables operativas en Compose. `OTEL_ENDPOINT` permite configurar la URL interna del Collector. `GRAFANA_PORT` controla el puerto local de Grafana. El modo aislado E2E usa `OBSERVABILITY_MODE=off` para evitar iniciar un conjunto adicional. La puerta global prueba la canalización en el conjunto principal.

El receptor HTTP de comprobación del Collector se usa solo para sondeos sintéticos de los dos servicios del portal. Es un componente experimental aislado de los procesos de negocio. Sus métricas identifican cada destino mediante `probe_target` y eliminan la URL antes de la exportación. La comprobación de arranque usa salud HTTP y la puerta verifica las tres señales por separado.

En desarrollo se verificó una caída real del Collector mientras una cuenta sintética inició sesión, registró un cliente, actualizó su estado y consultó el detalle a través del BFF.

## Indicadores de experiencia

El BFF recibe eventos de diálogo, resultados de formularios y navegación. Las dimensiones compact, medium y wide describen anchos CSS. Coarse y fine describen el puntero primario. Laboratory distingue automatización de user. Una cancelación se cuenta aparte de los fallos de formulario.

Grafana presenta conteos y percentiles en una ventana de 30 minutos. Los objetivos de campo son LCP ≤ 2500 ms, INP ≤ 200 ms y CLS ≤ 0.1. Consulta el conteo junto al percentil. Sin interacción elegible o soporte de la API puede faltar una serie. La navegación interna y la restauración emiten eventos de conteo propios. Los Web Vitals mantienen el ciclo que mide la biblioteca. La validación de los objetivos requiere muestras de campo suficientes.

El límite de 120 eventos aceptados por minuto y proceso reserva 24 para errores del navegador, 32 para Web Vitals y 64 para experiencia. Los eventos de navegación y diálogo no consumen la reserva de diagnóstico. El dashboard cuenta rechazos por grupo.

### Duración de tareas y segmentación

La duración de un formulario empieza al aceptar la confirmación, si aplica, y termina al recibir la respuesta de la acción. El directorio mide consultas iniciadas por la persona. El panel separa resultado, operación, tipo de puntero, ancho CSS, familia de navegador, versión del portal y origen de muestra. El servidor aplica la versión de compilación y valida listas cerradas para operación y navegador. El agente de usuario crudo y las entradas del formulario quedan fuera de los eventos.

El navegador emite `horizontal_overflow` una vez por documento si una vista de menos de 1024 px CSS presenta desbordamiento horizontal al cargar, navegar o cambiar de tamaño. La señal conserva las categorías de viewport, entrada y navegador. La métrica y su panel de Grafana distinguen campo y laboratorio. La comprobación de observabilidad inyecta un evento sintético y verifica su llegada a Prometheus.

Para evaluar campo usa `sample="user"`. Consulta p75 y cantidad de observaciones en ventanas de 30 minutos por segmento. Los percentiles de tareas requieren cinco observaciones. Los eventos de Playwright y las sondas con valores controlados usan `laboratory`; prueban el envío, el cálculo y la segmentación, pero no aportan evidencia de uso real.
