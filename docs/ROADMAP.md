# Hoja de ruta y registro de verificación

Este documento sigue el estado de las fases del MVP de **Folio**, separa las comprobaciones automatizadas ya implementadas de los ensayos manuales en Arch Linux y registra los resultados reales de verificación conforme a [las convenciones del proyecto](../AGENTS.md).

Referencias relacionadas: [Requisitos](REQUIREMENTS.md) · [Arquitectura](ARCHITECTURE.md) · [Diseño](DESIGN.md) · [Decisiones](DECISIONS.md) · [README](../README.md) · [Nota de referencia](fixtures/Markdown.md)

## Fases del MVP

### Fase 0 — Repositorio y documentación (`R0`)

- **Objetivo**: estructura base del proyecto, licencia MIT y los siete documentos de proyecto (`README.md`, `AGENTS.md`, `docs/REQUIREMENTS.md`, `docs/ARCHITECTURE.md`, `docs/DESIGN.md`, `docs/DECISIONS.md`, `docs/ROADMAP.md`).
- El 1 de diciembre de 2026 se verificaron en GitHub la visibilidad pública, la licencia MIT y los siete documentos de proyecto del commit `543e80a` en `main`. [Repositorio público](https://github.com/sebastiancarrasc0/inkdrop-alternative)

### Fase 1 — Biblioteca canónica, índice FTS5 y recuperación (`R2`, `R3`, `R4`, `R5`, `R6`, `R9`)

- **Objetivo**: almacenamiento Markdown + cabecera YAML `version: 1` con hash BLAKE3, bloqueo exclusivo de biblioteca, papelera recuperable en disco, detección y conservación de ediciones externas, índice SQLite FTS5 (`unicode61 remove_diacritics 2`) reconstruible, e intercambio `.md` por diálogo nativo.
- **Estado**: implementado en `src-tauri/src/{files.rs,index.rs,library.rs,main.rs,schema.sql}` y cubierto con pruebas unitarias/integración en `src-tauri/src/tests.rs` (incluyendo sanitización de consultas FTS5 con puntuación/operadores, limpieza de registros `.exchange.*` ante fallo y extensión `.md` por defecto en exportación).

### Fase 2 — Interfaz, editor CodeMirror, render local y accesibilidad (`R1`, `R7`, `R8`, `R10`)

- **Objetivo**: ventana nativa Tauri con biblioteca, lista virtualizada y documento; editor CodeMirror 6 que conserva documento e historial de deshacer entre vistas; cola de guardado `ActiveDraft` a los 500 ms con reintento/descarte de error; vista previa local con GFM, `rehype-highlight`, KaTeX (`trust: false`) y bloques Mermaid en `iframe` de origen opaco; atajos de teclado (`Ctrl+N`, `Ctrl+K`, `Ctrl+S`, `Ctrl+\`, `F6`/`Mayús+F6`, `Supr`) y preferencias persistentes.
- **Estado**: implementado en `src/{main.tsx,api.ts,workspace.ts,draft.ts,Panels.tsx,Editor.tsx,Preview.tsx,diagram.ts,preferences.ts,style.css}` y `public/diagram.html`, con pruebas unitarias en `src/draft.test.ts` y `src/Preview.test.tsx`.

### Fase 3 — Empaquetado Arch, 3.000 notas y aceptación gráfica (`R1`, `R7`–`R11`)

- **Objetivo**: compilación con `makepkg -si` mediante `packaging/arch/PKGBUILD` y `io.folio.localnotes.desktop` (incluyendo `StartupWMClass=inkdrop-alternative`), medición con 3.000 notas (`large_library`) y validación gráfica sin red en Arch Linux / Wayland / Hyprland / Omarchy (foco, composición de acentos, portapapeles, escalado entre monitores y renderizado de [la nota de referencia](fixtures/Markdown.md)).
- **Estado**: recetas de empaquetado y prueba `large_library` preparadas; **pendiente** la compilación en Arch, la instalación en usuario limpio, la prueba sin red del binario empaquetado y la validación de compositor Wayland/Hyprland.

### Fase 4 — Gestión completa de notebooks y papelera (`R4`, `R5`, `R10`)

- **Objetivo**: contadores de notas activas por notebook, renombrado y eliminación segura de notebooks vacíos (protegiendo `Inbox`), purgado definitivo de notas en papelera y vaciado completo de papelera con confirmación explícita en la interfaz.
- **Estado**: implementado en `src-tauri/src/{files.rs,index.rs,library.rs,main.rs}` y `src/{api.ts,workspace.ts,Panels.tsx,main.tsx,style.css}`, con pruebas automatizadas en `src-tauri/src/tests.rs` (`book_counts_rename_and_delete_empty_book` y `purge_note_and_empty_trash_remove_files_and_clean_index`).

### Fase 5 — Productividad de escritura, ordenación y navegación avanzada (`R1`, `R5`, `R6`, `R7`, `R10`)

- **Objetivo**: ordenación persistente de notas sin consulta (`modified`, `created`, `title`), árbol plegable de sub-notebooks con auto-expansión del seleccionado, barra y atajos de formato Markdown en CodeMirror (`src/markdown.ts`), modo enfoque (`Ctrl Mayús \`), copia del Markdown al portapapeles, contador de palabras y caracteres, esquema navegable de encabezados (`src/outline.ts`) y casillas de tareas interactivas en vista previa (`src/Preview.tsx`).
- **Estado**: implementado en `src-tauri/src/{schema.sql,index.rs,main.rs}` y `src/{markdown.ts,outline.ts,Editor.tsx,Preview.tsx,api.ts,preferences.ts,workspace.ts,Panels.tsx,main.tsx,style.css}`, con pruebas en `src/outline.test.ts`, `src/markdown.test.ts`, `src/Preview.test.tsx` y `src-tauri/src/tests.rs` (`search_orders_by_modified_created_and_title`).

## Cobertura por requisito

| ID | Cobertura automatizada preparada | Aceptación manual / entorno pendiente |
| --- | --- | --- |
| `R0` | Visibilidad pública, licencia MIT y documentos confirmados con `gh api` en el commit `543e80a`. | — |
| `R1` | — | En Hyprland/Omarchy: escribir «pingüino, canción, ¿qué tal?», pegar texto multilínea, alternar paneles con `F6`/`Mayús+F6` y mover ventana entre escalas. |
| `R2` | `src/draft.test.ts` (espera de 500 ms, serialización al navegar/cerrar); `tests::rebuild_recovers_empty_books_hierarchy_tags_trash_and_search` (duplicado con otro UUID). | Navegar y cerrar inmediatamente tras editar en la app real; reabrir y comparar título, cuerpo y etiquetas. |
| `R3` | `src/draft.test.ts` (error de guardado, descarte de aviso, reintento y continuación sobre copia de conflicto); `tests::external_edit_preserves_original_and_local_draft`, `tests::interrupted_exchange_recovers_draft_once`, `tests::edit_between_read_and_exchange_retains_displaced_contents` (Linux), `tests::file_failure_leaves_note_intact_and_index_failure_rebuilds`, `tests::failed_replace_cleans_up_exchange_record` (no-Linux). | Simular disco no escribible, interrumpir un reemplazo en Linux y editar la misma nota desde otro proceso en sesión real. |
| `R4` | `tests::rebuild_recovers_empty_books_hierarchy_tags_trash_and_search` (envío a papelera y restauración al notebook origen); `tests::restores_into_inbox_after_removing_empty_origin`; `tests::purge_note_and_empty_trash_remove_files_and_clean_index`. | Comprobar flujo equivalente desde la interfaz, purgado individual y vaciado de papelera con confirmación. |
| `R5` | `tests::rebuild_recovers_empty_books_hierarchy_tags_trash_and_search` (notebook padre, hijo vacío, múltiples etiquetas y filtro por etiqueta); `tests::book_counts_rename_and_delete_empty_book` (contadores, renombrado y borrado de notebook vacío). | Seleccionar nota de etiqueta, cambiar de notebook y volver comprobando conservación de búsqueda, selección y desplazamiento de lista. |
| `R6` | `tests::rebuild_recovers_empty_books_hierarchy_tags_trash_and_search` (`arbol` → `Árbol` + coincidencia en cuerpo, orden BM25 y exclusión de papelera); `tests::search_handles_punctuation_quotes_and_operators`; `tests::search_orders_by_modified_created_and_title`. | Borrar el índice de prueba con la aplicación cerrada y repetir R4–R6 manualmente. |
| `R7` | `src/Preview.test.tsx` (GFM, tareas, resaltado, KaTeX, dos marcos Mermaid sobre [Markdown.md](fixtures/Markdown.md), casillas interactivas / solo lectura e índices de encabezado); `src/outline.test.ts` (encabezados y casillas fuera de bloques cercados); `src/markdown.test.ts` (comandos de formato, `toggleTaskAtIndex` y protección en solo lectura). | Abrir la nota de referencia sin red en la app empaquetada; comprobar tabla, código, fórmula, diagrama válido/inválido, cursor, formato, esquema, conmutación de tareas y deshacer. |
| `R8` | `src/Preview.test.tsx` (omisión de HTML crudo, filtrado de protocolos no permitidos, reemplazo de `<img>`, `sandbox="allow-scripts"` sin `allow-same-origin`). | Confirmar en el binario empaquetado ausencia de solicitudes de red por imágenes remotas y aislamiento del marco Mermaid respecto a comandos Tauri. |
| `R9` | `tests::plain_markdown_roundtrips_bytes_and_collision_preserves_destination` (acentos, CRLF, sin salto final, colisión con sufijo numérico). | Repetir importación y exportación mediante selector nativo (`xdg-desktop-portal`) en Arch/Hyprland. |
| `R10` | — | Ajustar fuente/tamaño, arrastrar separadores y usar flechas, ocultar ambos paneles y recuperarlos por teclado, reiniciar y validar preferencias y `Supr` dentro del editor. |
| `R11` | `tests::large_library` (`#[ignore]`, 3.000 notas, reconstrucción y búsqueda). | Ejecutar `makepkg -si`, instalar en usuario limpio, reabrir sin red y medir búsqueda, reconstrucción, selección y scroll con 3.000 notas. |

## Registro de verificaciones

| Fecha | Entorno | Comandos | Resultado | Pendientes |
| --- | --- | --- | --- | --- |
| Previo a esta sesión (según [README](../README.md)) | Entorno de autoría inicial | Pruebas aisladas de búsqueda con 3.000 filas en SQLite y cola de guardado | Reportado en `README.md` como comprobación parcial inicial | Compilación completa, empaquetado Arch y prueba gráfica en Wayland/Hyprland |
| 2026-12-01 | Windows (sesión sin `node`, `npm`, `cargo`, `rustc` ni `git` en `PATH`, sin `node_modules` ni `src-tauri/target`) | Inspección de herramientas y árbol del repositorio; revisión estática tras editar `src/draft.ts`, `src/workspace.ts`, `src/main.tsx`, `src/draft.test.ts`, `src-tauri/src/{index.rs,files.rs,main.rs,tests.rs}` y crear `docs/ROADMAP.md` | Verificación en ejecución pendiente en este equipo por ausencia de toolchain | Ejecutar `npm install`, `npm test`, `npm run build`, `cargo test --manifest-path src-tauri/Cargo.toml`, `large_library`, `makepkg -si` y pruebas de aceptación en Arch/Wayland/Hyprland/Omarchy |
| 2026-12-01 (Fase 4) | Windows (mismo entorno sin `node`, `npm`, `cargo` ni `rustc` en `PATH`) | Revisión estática de contrato `src/api.ts` ↔ `src-tauri/src/main.rs`, operaciones de disco y SQLite en `files.rs`/`index.rs`/`library.rs`, UI React (`Panels.tsx`, `main.tsx`, `style.css`) y `io.folio.localnotes.desktop` tras implementar gestión de notebooks y purgado/vaciado de papelera | Sin cambios en la disponibilidad de toolchain: compilación y ejecución de pruebas siguen pendientes en este equipo | Ejecutar `npm test`, `npm run build`, `cargo test --manifest-path src-tauri/Cargo.toml` y validar en Arch/Wayland/Hyprland |
| 2026-12-01 (Fase 5) | Windows (mismo entorno sin `node`, `npm`, `cargo` ni `rustc` en `PATH`) | Revisión estática de `schema.sql` ↔ `index.rs`, `src/markdown.ts`, `src/markdown.test.ts`, `Panels.tsx`, `main.tsx`, `workspace.ts`, `preferences.ts` y pruebas Rust | Pendiente ejecutar pruebas y compilación en máquina con Node.js 22+ y Rust | Ejecutar `npm test`, `npm run build`, `cargo test --manifest-path src-tauri/Cargo.toml` y pruebas de aceptación en Arch/Wayland/Hyprland |
| 2026-12-01 (`antigravity/esquema-y-tareas`) | Windows (`git` y `gh`; sin `node`, `npm`, `cargo` ni `rustc`) | Revisión estática de `src/outline.ts`, `src/outline.test.ts`, `src/markdown.ts`, `src/markdown.test.ts`, `src/Preview.tsx`, `src/Preview.test.tsx`, `src/main.tsx` y `src/style.css` en `.worktrees/antigravity` | Revisión estática completada sin ejecución local de Vitest/Vite | Ejecutar `npm test`, `npm run build` y validar en Arch/Wayland/Hyprland (casillas de `docs/fixtures/Markdown.md` sin red, `Ctrl+Z`, esquema de encabezados, foco y escalado) |
