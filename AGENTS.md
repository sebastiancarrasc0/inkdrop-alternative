# Convenciones de Folio

- Escribir la interfaz y la documentación en español. Usar identificadores descriptivos en TypeScript y Rust.
- Mantener el acceso a archivos, los diálogos nativos, la validación de revisiones y SQLite en Rust. Los comandos de React se declaran en `src/api.ts` y se corresponden con el enum de `src-tauri/src/main.rs`.
- Conservar en CodeMirror el documento y el historial de deshacer mientras cambia el modo de vista. La cola de `src/draft.ts` mantiene la instantánea que espera confirmación del disco. Zustand guarda preferencias y el ámbito de navegación.
- Aplicar cambios al formato de nota con una versión explícita y un lector compatible o migración. Probar una biblioteca anterior y la reconstrucción desde sus archivos.
- Comprobar guardado, recuperación y fallos con directorios temporales. Las pruebas Rust crean sus propias bibliotecas.
- Antes de cerrar una fase, ejecutar sus comprobaciones de [aceptación](docs/REQUIREMENTS.md). Registrar entorno, comandos, resultados y pendientes en [ROADMAP.md](docs/ROADMAP.md).
- Para cambios de editor y de escritorio, registrar la prueba de foco, acentos, portapapeles y escalado en Arch/Wayland. Para cambios de render, importar la [nota de referencia](docs/fixtures/Markdown.md) y probar la versión empaquetada sin red.
