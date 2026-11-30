# Sistema visual del portal

El portal toma como referencia la paleta azul corporativa de biometric-document-platform. Usa un fondo degradado, paneles blancos, navegación azul marino y un acento azul para acciones y foco. Los colores de estado se acompañan con texto. Los tokens de `frontend/src/lib/shared/presentation/tokens.css` controlan espacio, jerarquía, superficies, bordes, radios, sombras y movimiento. El cuerpo y los controles de captura usan una base de 16 px. Las fechas en tablas usan números tabulares.

El portal usa el [PNG de la aplicación](../frontend/static/app-icon.png) en la pestaña del navegador, el inicio de sesión, la navegación, el indicador de actividad y la página de error. Las marcas decorativas se ocultan a las tecnologías de asistencia.

Vite sirve los TTF de Candara Regular y Bold desde el mismo origen. El layout precarga Regular y la hoja de estilos declara ambos pesos con `font-display: swap`. Los controles nativos y las dos interfaces de Swagger también usan Candara.

El espacio exterior de las páginas y el relleno de paneles y diálogos usan el token `--space-5`, equivalente a 24 px por lado con la base de 16 px. En el portal, el contenido ocupa el ancho disponible entre el menú y el borde de la ventana. Los campos de texto, contraseñas, selecciones y opciones de formulario usan Candara Regular (400).

La ruta `/docs` usa el fondo del navegador sin el degradado del portal. El tema de Swagger proviene de su hoja de estilos original. El portal aísla sus reglas de la interfaz de Swagger y aplica únicamente la familia tipográfica.

La columna Cambiar estado del Directorio ofrece un selector y la acción Aplicar para cada cliente. El portal pide confirmación y actualiza el listado con los filtros y la página vigentes. Los enlaces existentes a `/components` redirigen al Directorio. Al registrar un cliente, el diálogo muestra el nombre y el correo para revisión. Al guardar, el Directorio presenta el aviso de éxito. Los botones usan atributos HTML tipados y concentran variantes y envío pendiente. El selector tiene una lista propia con marca de selección, desplazamiento de la opción activa y cierre con Escape. La contraseña puede mostrarse u ocultarse. El paginador reúne el rango de resultados, selector de tamaño y saltos a primera, anterior, siguiente y última página. Mantiene los extremos y muestra puntos suspensivos donde omite números. En paneles angostos muestra Anterior, el resumen de página y Siguiente con objetivos de 48 px. Las opciones de tamaño empujan la navegación hacia abajo al abrirse. Durante la consulta conserva el rango confirmado y deshabilita los controles hasta recibir la respuesta. Los radios conservan semántica nativa y se envían con el formulario de estado. La fecha de registro la genera el servidor.

En pantallas angostas el menú hamburguesa permanece accesible en el encabezado y abre un cajón modal. El selector de idioma muestra la bandera y el código ES o EN en un control táctil de 48 px. La lista muestra los nombres completos y recupera el foco tras la selección. En escritorio, el botón de la barra lateral alterna entre el menú completo y una barra compacta. El enlace al Directorio mantiene su ícono y nombre accesible al contraer la barra. El botón conserva el foco al alternar y los íconos de Directorio y Perfil permanecen disponibles. Perfil reúne la cuenta activa, el selector de idioma con banderas y el cierre de sesión mediante POST. El directorio presenta fichas en anchos de hasta 40 rem con correo, estado, registro y un enlace al detalle de 48 px de alto y los controles de cambio de estado. Conserva la semántica de tabla. En vistas más amplias, la tabla mantiene una región desplazable con teclado. Las vistas sin filas muestran un estado vacío y ocultan la tabla, los filtros y la paginación. Si un filtro elimina las coincidencias, se ofrece limpiarlo. Si la página dejó de existir, se ofrece volver a la primera. Los controles principales usan un objetivo táctil de 48 px. El texto y los enlaces en tabla conservan densidad de lectura y cuentan con foco visible. [Patrones APG de W3C](https://www.w3.org/WAI/ARIA/apg/patterns/) · [Criterio de reflow](https://www.w3.org/WAI/WCAG22/Understanding/reflow.html)

«Nuevo cliente» abre `/customers/new`. El detalle del cliente muestra los datos y ofrece «Editar estado» para abrir `/customers/{customer_id}/edit`. Cada formulario tiene su encabezado, una opción para regresar a su pantalla de origen y un diálogo de resultado tras guardar. Con JavaScript, el botón de envío se habilita cuando los controles cumplen sus restricciones. La edición requiere elegir un estado distinto. El servidor valida cada envío, incluido el respaldo HTML. La confirmación de estado y el respaldo HTML se conservan en la página de edición.

## Verificación

El portal ofrece español de México (`es-MX`) e inglés de México (`en-MX`). El selector cambia textos, formatos y mensajes en la misma página. La preferencia se guarda en una cookie para preparar la siguiente carga del documento. El selector del inicio de sesión distingue español e inglés con las banderas de México y Estados Unidos. Las imágenes se sirven con el portal. [Banderas de dominio público de Flagpedia](https://flagpedia.net/download)

El indicador global cubre la página en blanco mientras se procesan solicitudes del portal, incluidas las acciones de formulario, los datos de navegación y Swagger del BFF. El ícono alterna la luminosidad de sus tonos azules sobre el mensaje centrado y permanece estático con movimiento reducido. El diálogo activo tiene prioridad y la telemetría de fondo queda fuera del indicador. Al terminar las solicitudes, se habilita la página y se recupera el foco cuando el control original sigue presente.

Los paneles y controles usan un solo contorno. El foco se dibuja dentro de ese contorno. Los botones cambian de fondo al pulsarse, incluso con movimiento reducido.

Los campos de texto y los selectores propios requieren un placeholder en su contrato. Cada campo conserva su etiqueta visible y los radios y casillas identifican sus opciones con texto.

El diálogo compartido presenta confirmaciones, avisos, errores, detalles de validación y resultados exitosos. Usa iconos y colores por tipo, permite cerrar con Escape y restaura el foco. Los resultados de formularios conservan un diálogo con enlace para cerrar sin JavaScript. Si la solicitud HTML se rechaza antes de montar SvelteKit, el servidor entrega una tarjeta de recuperación accesible desde el inicio del portal.

- `make test-responsive` ejecuta Playwright en 320×568, 360×800, 390×844, 430×932, 768×1024, 820×1180, 1024×768, 1280×800, 1440×900 y 1920×1080. Comprueba reflow, filtro, menú colapsable, detalle, formularios, login y contenedor de Swagger.
- `make quality-accessibility` usa axe-core y comprueba selección por teclado y retorno del foco.
- `make test-visual` compara tres referencias PNG en Chromium Linux con movimiento reducido. `UPDATE_VISUAL=1 make test-visual` actualiza esas referencias cuando cambia intencionalmente el diseño.
- `make quality-ui` reúne esos controles y comprueba el envío sanitizado de telemetría real del navegador.

Las dimensiones se prueban por emulación. Una auditoría automatizada cubre las reglas que puede detectar. El objetivo del diseño es WCAG 2.2 AA. La revisión de contraste y teclado se documenta junto a los resultados observados.

## Ejecución registrada

La matriz de diez tamaños, el control de teclado y foco, axe-core y el envío sanitizado del navegador pasaron en Chromium, Firefox y WebKit de Playwright en macOS. Firefox ejecuta axe en modo de compatibilidad y la comprobación con texto al 125 % usa una página nueva para aislar su evaluación. La puerta de Docker usa Chromium sobre Linux y compara las referencias de 320, 768 y 1440 px. La evidencia corresponde a emulación y navegador de escritorio.

El portal adapta la experiencia de biometric-document-platform a sus rutas en Svelte. El acceso usa vidrio azul, tarjeta centrada y pie legal. La zona protegida combina una superficie clara con navegación lateral fija en escritorio y un cajón modal en móvil. Los encabezados de página, colores, controles, diálogos y paginador comparten los tokens de presentación.
