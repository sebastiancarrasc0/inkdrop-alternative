# Arquitectura y recuperación

## Biblioteca canónica

La raíz contiene `notebooks/`, `trash/` y un bloqueo de escritor. Un directorio de notebook lleva `notebook.yml` con `id` y `name`. Su padre se determina al recorrer el árbol. La aplicación usa el UUID como nombre inicial de directorio. El manifiesto conserva el nombre visible aunque el notebook esté vacío. Inbox tiene un UUID reservado.

```text
library/
  notebooks/<notebook>/notebook.yml
  notebooks/<notebook>/<nota>.md
  notebooks/<notebook>/<hijo>/notebook.yml
  trash/<notebook-de-origen>/<instante-unix-ms>/<nota>.md
```

Cada nota contiene una cabecera YAML UTF-8 delimitada por líneas `---`. Los campos son `version: 1`, `id`, `title`, `tags`, `created` y `modified`. Las fechas son UTC en RFC 3339. El UUID del nombre debe coincidir con la cabecera. El lector conserva los bytes UTF-8 del cuerpo después del delimitador, incluidos los finales de línea. La revisión BLAKE3 cubre el archivo completo.

Papelera, restauración y movimiento cambian la ruta mediante un renombrado. En Linux se exige que el destino esté libre. La ruta de papelera conserva la fecha y el origen en la misma operación. Restaurar usa Inbox cuando el directorio de origen ha desaparecido.

## Índice

El esquema está en `src-tauri/src/schema.sql`. Cada notebook proyecta su padre y ruta relativa. Cada nota proyecta notebook de origen, ruta, revisión, título, extracto, fecha de creación, fecha de modificación y fecha de borrado. `tags` y `note_tags` representan la relación múltiple. FTS5 conserva UUID, título y cuerpo. La consulta usa términos citados con prefijo y parámetros enlazados. El peso BM25 del título es ocho y el del cuerpo uno. Sin consulta, la lista se ordena según el criterio elegido (`modified` por defecto, `created` o `title`).

Al abrir, recuperar el foco o pedir una reconstrucción, Rust crea una base temporal en la caché, recorre los manifiestos y la papelera en una transacción y publica el índice terminado. Los errores de lectura indican el archivo afectado cuando es posible. Una cabecera dañada se puede reparar en un editor externo y volver a indexar. La biblioteca admite una instancia escritora de Folio.

## Guardado y recuperación

1. CodeMirror emite cambios de contenido. La sesión activa mantiene título, etiquetas, cuerpo y revisión de base. Reinicia el temporizador de 500 ms con cada edición.
2. La cola serializa las escrituras. Si entra texto durante una petición, la siguiente escritura usa la revisión recibida y el último contenido local. Navegar y cerrar esperan el vaciado. Un error mantiene el borrador activo y habilita el reintento.
3. Rust compara la revisión con el Markdown actual. Ante una edición externa ya visible, crea una nota de conflicto con otro UUID. El archivo externo conserva su identidad.
4. Para reemplazar en Linux, Rust escribe y sincroniza un temporal en el mismo directorio, publica un registro `.exchange.<id>.<revision-base>.<id-copia>` e intercambia registro y archivo mediante `RENAME_EXCHANGE`. Comprueba el contenido desplazado antes de retirar el registro. Si un escritor externo ganó la carrera entre comparación e intercambio, guarda también ese contenido bajo el UUID de copia.
5. El arranque revisa los registros pendientes. Tras una interrupción anterior al intercambio, puede recuperar el borrador completo como copia. Tras el intercambio, retira la revisión anterior conocida o conserva la versión discordante. El UUID de copia permite repetir la recuperación.
6. Después de sincronizar el archivo y el directorio, Rust actualiza SQLite. Si falla, intenta reconstruir desde disco. Un segundo fallo se comunica como advertencia de índice pendiente junto con la revisión escrita.

Los temporales `.writing-*` incompletos y los notebooks `.new-*` que quedaron sin publicar se excluyen del recorrido. La recuperación de intercambio se dirige a Linux. La equivalencia de garantías en otros sistemas requiere pruebas específicas.

## Comandos y permisos

El contrato tipado incluye catálogo (con contadores activos por notebook), reconciliación, búsqueda, apertura, creación, guardado, duplicado, movimiento, papelera, restauración, purgado definitivo, vaciado de papelera, notebook nuevo, renombrado y eliminación de notebook vacío, importación, exportación y apertura de enlace. Rust ejecuta el trabajo de almacenamiento fuera del hilo gráfico. Los componentes de React usan UUID. La selección de rutas externas ocurre en el diálogo nativo de Rust.

Las operaciones canónicas abren componentes relativos a un directorio con `cap-std` y comprueban tipo de archivo y enlaces simbólicos. El renombrado de un notebook reescribe `notebook.yml` mediante temporal y sincronización de directorio; la eliminación exige que el notebook esté vacío (sin notas ni sub-notebooks) y nunca permite modificar `Inbox`. El purgado definitivo y el vaciado de papelera operan únicamente sobre notas bajo `trash/` y limpian los directorios de fecha y origen que quedan vacíos. Los archivos importados reciben otro UUID. Un destino de exportación ocupado recibe un sufijo numérico. Se exporta el cuerpo Markdown. El diálogo impide escribir exportaciones dentro de la biblioteca o de su caché.

El frontend omite HTML crudo y reemplaza imágenes por su texto alternativo. Los enlaces HTTP, HTTPS y mailto se abren mediante una acción explícita y una segunda validación en Rust. KaTeX usa `trust: false`. Cada bloque Mermaid carga un marco local con `sandbox="allow-scripts"`, CSP propia y origen opaco. El marco recibe únicamente texto del padre. El frontend principal valida el emisor de los mensajes de tamaño. Los comandos propios requieren un secreto por sesión instalado en el documento principal. Los puntos de extensión internos son el mapa de renderizadores y el enum de comandos.
