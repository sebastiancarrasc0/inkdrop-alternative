# Diseño de interacción

El recorrido biblioteca → lista → nota permanece en una ventana. La barra superior conserva controles para mostrar ambos paneles y abrir preferencias. La biblioteca reúne todas las notas, notebooks anidados, etiquetas, importación y papelera. Cada contexto recuerda búsqueda, nota seleccionada y posición de lista durante la sesión.

La lista presenta una fila por nota con título, extracto y fecha. Un borde vertical marca la selección. Solo se montan las filas visibles y un pequeño margen. Cada notebook muestra el recuento de notas activas; al seleccionar un notebook distinto de Inbox, el encabezado de la lista ofrece acciones para renombrarlo o eliminarlo cuando esté vacío. En la vista de Papelera, el encabezado permite vaciarla previa confirmación. El documento muestra el notebook, el título editable, las etiquetas separadas por comas y los tres modos de vista. El menú de acciones contiene duplicado, movimiento, exportación y papelera. Una nota eliminada se abre para lectura con la fecha y controles para restaurarla o eliminarla definitivamente tras confirmación explícita.

La superficie verde oscura diferencia los tres paneles mediante tonos y separadores. El acento claro identifica selección y foco. DM Sans se usa en navegación e IBM Plex Mono en la fuente Markdown. Preferencias permite elegir la monoespaciada del sistema y ajustar el tamaño entre 12 y 24 px. La fuente de KaTeX y las tipografías de la aplicación se incluyen en la distribución. En el árbol de biblioteca los notebooks con hijos se pueden plegar y expandir; la lista permite ordenar sin consulta por última modificación, fecha de creación o título A–Z. El editor ofrece barra de formato Markdown y contador de palabras y caracteres, y el menú de nota incluye copiar el cuerpo Markdown al portapapeles. En vista dividida y lectura, las casillas de tareas se pueden conmutar conservando el historial de deshacer de CodeMirror (deshabilitadas en papelera) y la barra del documento ofrece un panel opcional de esquema de encabezados para saltar al editor y a la vista previa.

| Acción | Teclado |
| --- | --- |
| Crear nota | Ctrl N |
| Buscar en el contexto activo, recuperando la lista oculta | Ctrl K |
| Guardar inmediatamente | Ctrl S |
| Siguiente / anterior panel visible | F6 / Mayús F6 |
| Alternar editor, dividido y lectura | Ctrl y barra inversa |
| Alternar modo enfoque (ocultar/restaurar biblioteca y lista) | Ctrl Mayús y barra inversa |
| Formato Markdown (negrita, cursiva, código) | Ctrl B / Ctrl I / Ctrl E |
| Formato Markdown (tachado, encabezado, cita, tareas, enlace) | Ctrl Mayús X / H / . / L / K |
| Recorrer notas desde la lista | Flechas, Inicio, Fin |
| Enviar la selección a papelera desde la lista | Supr |
| Ajustar el ancho de un separador enfocado | Flechas izquierda y derecha |
| Recuperar panel oculto | Tab hasta el control de la barra superior, Intro |

El editor conserva su instancia al alternar vistas. El estado inferior indica «Cambios pendientes», «Guardando…», «Guardado» o «Error al guardar». El error presenta la causa y permite reintentar con el borrador activo. Un conflicto muestra un aviso y conserva ambos textos. Se debe comprobar que la composición, los atajos y el portapapeles funcionan con las asignaciones reales de Hyprland.
