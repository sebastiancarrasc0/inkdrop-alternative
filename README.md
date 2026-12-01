# Folio

Folio es una aplicación de escritorio gratuita para escribir notas Markdown. Cada nota se puede abrir en un editor de texto. Los notebooks son directorios, la papelera se recupera desde disco y SQLite permite buscar en el título y el cuerpo. El proyecto se distribuye con la [licencia MIT](LICENSE).

La primera plataforma de aceptación es Arch Linux con Wayland, Hyprland y Omarchy. El código incluye la ventana Tauri, el editor CodeMirror, la vista dividida, la búsqueda y la receta de empaquetado. **La compilación, la instalación y la prueba gráfica en Arch están pendientes.** Se comprobó la lógica de búsqueda sobre 3.000 filas en SQLite y el comportamiento de la cola de guardado en una prueba aislada. Windows y macOS son destinos posteriores. El [registro por fase](docs/ROADMAP.md) distingue las comprobaciones realizadas de los ensayos preparados.

## Ejecutar en Arch

Se necesita Rust estable, Node.js 22 o posterior, npm y la cadena de compilación de Arch. Instala las bibliotecas de escritorio y un portal con selector de archivos. [Prerrequisitos de Tauri](https://v2.tauri.app/start/prerequisites/)

```sh
sudo pacman -S --needed base-devel rust nodejs npm webkit2gtk-4.1 gtk3 openssl librsvg pkgconf xdg-utils xdg-desktop-portal xdg-desktop-portal-gtk
```

Desde la raíz del proyecto, dentro de la sesión Wayland del usuario:

```sh
npm install
npm run tauri dev
```

Pulsa **Nueva nota** para escribir en Inbox. El botón junto a **Notebooks** crea un notebook raíz o un hijo. Las etiquetas se separan con comas bajo el título. Las acciones de duplicar, mover, exportar y enviar a papelera están en el menú de la nota. **Importar Markdown** abre el selector nativo.

## Compilar y comprobar

```sh
npm test
npm run build
cargo test --manifest-path src-tauri/Cargo.toml
cargo test --manifest-path src-tauri/Cargo.toml large_library -- --ignored --nocapture
npm run tauri build -- --no-bundle
```

La primera resolución de dependencias requiere red. El ejecutable de producción incluye el frontend, Mermaid, KaTeX y las fuentes. La prueba del escritorio sin conexión figura en la hoja de ruta.

## Paquete de Arch

Desde un checkout con el contenido confirmado en Git:

```sh
git archive --format=tar.gz --prefix=inkdrop-alternative-0.1.0/ -o packaging/arch/inkdrop-alternative-0.1.0.tar.gz HEAD
cd packaging/arch
makepkg -si
```

También se puede extraer el paquete fuente de Arch y ejecutar `makepkg -si` desde el directorio que contiene el PKGBUILD y el tar de fuentes. El paquete instala el ejecutable `inkdrop-alternative` y el lanzador **Folio**.

## Localizar o recuperar notas

En Linux la biblioteca reside en `${XDG_DATA_HOME:-~/.local/share}/io.folio.localnotes/library`. La caché está en `${XDG_CACHE_HOME:-~/.cache}/io.folio.localnotes`. Copia la biblioteca completa para conservar notas, etiquetas, notebooks vacíos y papelera. **Preferencias → Reconstruir índice** vuelve a leer la biblioteca. La aplicación también la reconcilia al abrir y al recuperar el foco.

- [Requisitos y casos de aceptación](docs/REQUIREMENTS.md)
- [Formato de archivos y recuperación](docs/ARCHITECTURE.md)
- [Interacción y teclado](docs/DESIGN.md)
- [Fases y resultados](docs/ROADMAP.md)
- [Decisiones técnicas](docs/DECISIONS.md)
- [Convenciones del proyecto](AGENTS.md)
