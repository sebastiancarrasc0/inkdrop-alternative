# Decisiones

| Decisión | Motivo y coste |
| --- | --- |
| Tauri 2, Rust y WebKitGTK | Aprovechar el webview del escritorio reduce la distribución del motor. Electron ofrecería Chromium uniforme. La elección exige validar entrada, foco y escalado en el compositor objetivo. |
| React, TypeScript estricto y CodeMirror 6 | React construye la biblioteca y los controles. CodeMirror administra texto, selección y deshacer. La vista dividida comparte una instantánea para lectura. Zustand concentra navegación y preferencias. |
| CSS propio y fuentes locales | Tres paneles densos requieren separadores, estados y variables que puedan compartir aplicación y editor. Se evita una dependencia inicial de estilos utilitarios. |
| Markdown canónico y manifiestos YAML | El usuario puede leer y respaldar los archivos con herramientas comunes. El nombre UUID mantiene la ruta estable al editar el título. Un manifiesto identifica incluso un notebook vacío. |
| SQLite derivado con FTS5 | Los filtros y las búsquedas consultan una proyección regenerable. La reconstrucción completa favorece la recuperación simple. Su coste al recuperar foco debe medirse con 3.000 archivos reales. |
| Papelera como directorios por origen y fecha | Un renombrado conserva la información necesaria para restaurar sin coordinar dos escrituras canónicas. |
| Reemplazo por intercambio en Linux | El registro durable permite conservar la edición desplazada si hay una carrera con otro editor. Requiere un sistema de archivos que admita `renameat2` con intercambio. |
| React Markdown, GFM, KaTeX y Mermaid local | La vista de lectura funciona con recursos empaquetados. El proceso de construcción genera un script clásico independiente para el marco Mermaid de origen opaco. |
| Licencia MIT | Permite usar, modificar y redistribuir el proyecto conservando el aviso. Las dependencias y las fuentes mantienen sus licencias originales. |

La jerarquía de navegación toma como referencia el flujo de trabajo de Inkdrop. Folio tiene nombre, marca, colores y componentes propios. [Producto de referencia](https://www.inkdrop.app/) · [Manual de Inkdrop](https://docs.inkdrop.app/)

La extensión de renderizadores y comandos se realiza en el código del proyecto. La carga de plugins de terceros corresponde a una etapa posterior.
