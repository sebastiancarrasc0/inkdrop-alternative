#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod files;
mod index;
mod library;
#[cfg(test)]
mod tests;

use anyhow::{ensure, Context, Result};
use library::{Draft, Library, Relocate};
use serde::Deserialize;
use serde_json::{json, Value};
use std::{path::PathBuf, sync::{Arc, Mutex, atomic::{AtomicBool, Ordering}}};
use tauri::{Emitter, Manager, WebviewUrl, WebviewWindowBuilder};
use uuid::Uuid;

struct Session {
    token: String,
    data: PathBuf,
    cache: PathBuf,
    library: Mutex<Option<Library>>,
    close_guard: AtomicBool,
}

#[derive(Deserialize)]
#[serde(tag="op",rename_all="camelCase")]
enum Command {
    OpenLink { url: String },
    Catalog, Reconcile, Search { scope: index::Scope, query: String, #[serde(default)] sort: index::SortOrder },
    Open { id: Uuid }, Create { book: Option<Uuid>, tags: Vec<String> },
    Save { draft: Draft }, Duplicate { id: Uuid }, Relocate { id: Uuid, action: Relocate },
    Purge { id: Uuid }, EmptyTrash,
    NewBook { name: String, parent: Option<Uuid> }, RenameBook { id: Uuid, name: String }, DeleteBook { id: Uuid },
    Import { book: Option<Uuid> }, Export { id: Uuid },
}

fn run(session: &Session, cmd: Command) -> Result<Value> {
    let mut guard = session.library.lock().map_err(|_| anyhow::anyhow!("Biblioteca bloqueada"))?;
    let already_open = guard.is_some();
    if guard.is_none() { *guard = Some(Library::open(&session.data, &session.cache)?); }
    let lib = guard.as_mut().unwrap();
    if !matches!(cmd, Command::Reconcile) { lib.ready()?; }
    Ok(match cmd {
        Command::OpenLink { url } => {
            let parsed = url::Url::parse(&url)?;
            ensure!(matches!(parsed.scheme(), "https" | "http" | "mailto"), "Protocolo no permitido");
            open::that_detached(parsed.as_str())?;
            Value::Null
        }
        Command::Reconcile => { if already_open { lib.reconcile()? } json!(index::catalog(&lib.db)?) }
        Command::Catalog => json!(index::catalog(&lib.db)?),
        Command::Search { scope, query, sort } => json!(index::search_sorted(&lib.db, scope, query, sort)?),
        Command::Open { id } => json!(lib.open_note(id)?),
        Command::Create { book, tags } => json!(lib.create(book, tags)?),
        Command::Save { draft } => json!(lib.save(draft)?),
        Command::Duplicate { id } => json!(lib.duplicate(id)?),
        Command::Relocate { id, action } => json!(lib.relocate(id, action)?),
        Command::Purge { id } => { lib.purge_note(id)?; Value::Null }
        Command::EmptyTrash => json!(lib.empty_trash()?),
        Command::NewBook { name, parent } => json!(lib.new_book(name, parent)?),
        Command::RenameBook { id, name } => { lib.rename_book(id, name)?; Value::Null }
        Command::DeleteBook { id } => { lib.delete_book(id)?; Value::Null }
        Command::Import { book } => {
            let path = rfd::FileDialog::new().add_filter("Markdown", &["md"]).pick_file();
            json!(path.map(|p| lib.import(&p, book)).transpose()?)
        }
        Command::Export { id } => {
            let doc = lib.open_note(id)?;
            let name: String = doc.meta.title.chars().map(|c| if c.is_alphanumeric() || c == '-' || c == ' ' { c } else { '_' }).take(80).collect();
            let path = rfd::FileDialog::new().add_filter("Markdown", &["md"]).set_file_name(format!("{name}.md")).save_file();
            if let Some(mut p) = path {
                if p.extension().is_none() {
                    p.set_extension("md");
                }
                let parent = p.parent().context("Destino inválido")?.canonicalize()?;
                ensure!(!parent.starts_with(session.data.canonicalize()?) && !parent.starts_with(session.cache.canonicalize()?), "Elige un destino fuera de la biblioteca");
                json!(lib.export(&doc, &p)?)
            } else { Value::Null }
        }
    })
}

#[tauri::command]
async fn library_command(state: tauri::State<'_, Arc<Session>>, token: String, command: Command) -> Result<Value, String> {
    if token != state.token { return Err("Sesión inválida".into()); }
    let session = Arc::clone(state.inner());
    tauri::async_runtime::spawn_blocking(move || run(&session, command).map_err(|e| format!("{e:#}")))
        .await.map_err(|e| e.to_string())?
}

#[tauri::command]
fn enable_close_guard(state: tauri::State<'_, Arc<Session>>, token: String) -> Result<(), String> {
    if token != state.token { return Err("Sesión inválida".into()); }
    state.close_guard.store(true, Ordering::Release);
    Ok(())
}

#[tauri::command]
fn finish_close(window: tauri::WebviewWindow, state: tauri::State<'_, Arc<Session>>, token: String) -> Result<(), String> {
    if token != state.token { return Err("Sesión inválida".into()); }
    window.destroy().map_err(|e| e.to_string())
}

fn main() {
    tauri::Builder::default().setup(|app| {
        let token = Uuid::new_v4().to_string();
        app.manage(Arc::new(Session {
            token: token.clone(), data: app.path().app_data_dir()?.join("library"),
            cache: app.path().app_cache_dir()?, library: Mutex::new(None), close_guard: AtomicBool::new(false),
        }));
        let script = format!("if(window===window.top && ['/', '/index.html'].includes(location.pathname)) Object.defineProperty(window,'__FOLIO_SESSION__',{{value:'{token}'}});");
        WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
            .title("Folio").inner_size(1260., 800.).min_inner_size(760., 500.)
            .on_navigation(|u| {
                let local = (u.scheme() == "tauri" && u.host_str() == Some("localhost"))
                    || (matches!(u.scheme(), "http" | "https") && u.host_str() == Some("tauri.localhost"))
                    || (cfg!(debug_assertions) && u.scheme() == "http" && u.host_str() == Some("127.0.0.1") && u.port() == Some(1420));
                local && matches!(u.path(), "/" | "/index.html" | "/diagram.html")
            })
            .initialization_script(&script).build()?;
        Ok(())
    })
    .on_window_event(|window, event| {
        if let tauri::WindowEvent::CloseRequested { api, .. } = event {
            if window.state::<Arc<Session>>().close_guard.load(Ordering::Acquire) {
                api.prevent_close();
                let _ = window.emit("folio-close", ());
            }
        }
    })
    .invoke_handler(tauri::generate_handler![library_command, enable_close_guard, finish_close])
    .run(tauri::generate_context!()).expect("No se pudo iniciar Folio");
}
