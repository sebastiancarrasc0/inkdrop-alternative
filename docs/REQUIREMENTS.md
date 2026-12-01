# Requisitos del MVP

| ID | Resultado observable | Prueba de aceptación |
| --- | --- | --- |
| R0 | Repositorio público `inkdrop-alternative`, licencia MIT y siete documentos de proyecto | Inspeccionar la cuenta autenticada, visibilidad, licencia y árbol del commit remoto. |
| R1 | Ventana nativa con biblioteca, lista y documento | En Hyprland/Omarchy, escribir «pingüino, canción, ¿qué tal?», pegar texto multilínea, cambiar de panel con F6 y mover la ventana entre escalas. |
| R2 | Apertura, creación, duplicado y edición con guardado a los 500 ms de inactividad | Navegar y cerrar inmediatamente después de editar. Reabrir y comparar título, cuerpo y etiquetas. Comprobar que el duplicado tiene otro UUID. |
| R3 | Fallos recuperables y conservación de ediciones externas | Simular disco no escribible, reintentar y comprobar el borrador. Interrumpir un reemplazo y reabrir. Editar la misma nota desde otro proceso y localizar ambos cuerpos. |
| R4 | Papelera y restauración | Restaurar en el notebook de origen. Repetir después de eliminar su directorio vacío y comprobar la restauración en Inbox. |
| R5 | Notebooks anidados, etiquetas múltiples y filtros con contexto | Crear padre e hijo vacío. Seleccionar una nota de una etiqueta, cambiar de notebook y volver. Verificar búsqueda, selección y desplazamiento. |
| R6 | Búsqueda FTS5 sobre título y cuerpo e índice reconstruible | Buscar «arbol» con un título «Árbol» y una coincidencia en otro cuerpo. Comprobar orden y exclusión de papelera. Con la aplicación cerrada, borrar el índice de prueba y repetir R4–R6. |
| R7 | Edición, lectura y vista dividida con Markdown enriquecido local | Abrir la nota de referencia sin red. Verificar tabla, tareas, código, fórmula, diagrama correcto y mensaje del inválido. Escribir en medio de una frase y comprobar cursor y deshacer. |
| R8 | Aislamiento de contenido | Comprobar que el HTML se omite, los protocolos se filtran, las imágenes remotas no generan solicitudes y el marco Mermaid carece de acceso a comandos de biblioteca. |
| R9 | Intercambio .md por diálogo nativo | Importar un archivo con acentos, CRLF y sin salto final. Exportarlo, comparar los bytes y repetir con un destino ocupado. |
| R10 | Preferencias y navegación accesible | Ajustar fuente y tamaño. Arrastrar separadores, usar sus flechas, ocultar ambos paneles y recuperarlos por teclado. Reiniciar y verificar preferencias. Supr en el editor debe borrar texto. |
| R11 | Instalación en Arch y biblioteca de 3.000 notas | Compilar el PKGBUILD, instalar en un usuario limpio y reabrir sin red. Medir búsqueda, reconstrucción, selección y scroll con la biblioteca de prueba. |

La cobertura automatizada y los resultados ejecutados están registrados por separado en la [hoja de ruta](ROADMAP.md).
