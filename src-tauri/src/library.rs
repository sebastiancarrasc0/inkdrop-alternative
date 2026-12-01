use crate::{files::{self, Document, Header, Notebook}, index};
use anyhow::{bail, ensure, Context, Result};
use cap_std::{ambient_authority, fs::{Dir, OpenOptions}};
use chrono::Utc;
use rusqlite::Connection;
use serde::{Deserialize, Serialize};
use std::{fs, path::{Path, PathBuf}};
use uuid::Uuid;

pub struct Library {
    root: Dir,
    _lock: std::fs::File,
    cache: PathBuf,
    pub db: Connection,
    dirty_index: bool,
}

#[derive(Deserialize)]
pub struct Draft {
    pub id: Uuid,
    pub revision: String,
    pub title: String,
    pub tags: Vec<String>,
    pub body: String,
}

#[derive(Serialize)]
pub struct Saved {
    pub doc: Document,
    pub conflict: bool,
    pub warning: Option<String>,
}

pub fn inbox() -> Uuid { Uuid::parse_str(files::INBOX).expect("constant Inbox UUID") }

impl Library {
    pub fn open(data: &Path, cache: &Path) -> Result<Self> {
        fs::create_dir_all(data)?;
        fs::create_dir_all(cache)?;
        ensure!(fs::symlink_metadata(data)?.is_dir() && fs::symlink_metadata(cache)?.is_dir(), "Directorio de aplicación inválido");
        let root = Dir::open_ambient_dir(data, ambient_authority())?;
        if let Ok(meta) = root.symlink_metadata(".library.lock") { ensure!(meta.is_file(), "Bloqueo inválido"); }
        let mut options = OpenOptions::new();
        options.read(true).write(true).create(true);
        let lock = root.open_with(".library.lock", &options)?.into_std();
        fs2::FileExt::try_lock_exclusive(&lock).context("Otra ventana tiene abierta la biblioteca")?;
        files::ensure_dir(&root, "notebooks")?;
        files::ensure_dir(&root, "trash")?;
        let mut library = Self { root, cache: cache.into(), _lock: lock, db: Connection::open_in_memory()?, dirty_index: true };
        library.reconcile()?;
        Ok(library)
    }

    pub fn reconcile(&mut self) -> Result<()> {
        self.dirty_index = true;
        let tmp = tempfile::NamedTempFile::new_in(&self.cache)?;
        let mut db = Connection::open(tmp.path())?;
        index::populate(&self.root, &mut db)?;
        if index::book_path(&db, inbox()).is_err() {
            let book = Notebook { id: inbox(), name: "Inbox".into() };
            let path = files::notebook_file(&self.root, Path::new("notebooks"), &book)?;
            let tx = db.transaction()?;
            index::put_book(&tx, &book, None, &path)?;
            tx.commit()?;
        }
        db.close().map_err(|(_, e)| e)?;
        let index_file = self.cache.join("index.sqlite");
        // Close the old connection before replacing its file (also required on Windows).
        self.db = Connection::open_in_memory()?;
        tmp.persist(&index_file)?;
        self.db = Connection::open(index_file)?;
        self.dirty_index = false;
        Ok(())
    }

    pub fn ready(&mut self) -> Result<()> {
        if self.dirty_index { self.reconcile()? }
        Ok(())
    }

    pub fn open_note(&self, id: Uuid) -> Result<Document> {
        let (path, book, deleted) = index::location(&self.db, id)?;
        files::checked_document(&self.root, &path, book, deleted)
    }

    pub fn new_book(&mut self, name: String, parent: Option<Uuid>) -> Result<Uuid> {
        let name = name.trim();
        ensure!(!name.is_empty(), "Escribe un nombre para el notebook");
        let book = Notebook { id: Uuid::new_v4(), name: name.into() };
        let base = match parent { Some(id) => index::book_path(&self.db, id)?, None => PathBuf::from("notebooks") };
        files::notebook_file(&self.root, &base, &book)?;
        self.reconcile()?;
        Ok(book.id)
    }

    pub fn rename_book(&mut self, id: Uuid, name: String) -> Result<()> {
        ensure!(id != inbox(), "No se puede renombrar Inbox");
        let name = name.trim();
        ensure!(!name.is_empty(), "Escribe un nombre para el notebook");
        let path = index::book_path(&self.db, id)?;
        let dir = files::directory(&self.root, &path)?;
        files::write_manifest(&dir, &Notebook { id, name: name.into() })?;
        self.reconcile()
    }

    pub fn delete_book(&mut self, id: Uuid) -> Result<()> {
        ensure!(id != inbox(), "No se puede eliminar Inbox");
        ensure!(index::book_is_empty(&self.db, id)?, "Vacía el notebook y elimina sus sub-notebooks antes de borrarlo");
        let path = index::book_path(&self.db, id)?;
        files::remove_empty_book(&self.root, &path)?;
        self.reconcile()
    }

    pub fn purge_note(&mut self, id: Uuid) -> Result<()> {
        let (path, _, deleted) = index::location(&self.db, id)?;
        ensure!(deleted.is_some(), "Solo se pueden eliminar definitivamente notas en papelera");
        files::remove_file_and_prune_trash(&self.root, &path)?;
        let result = (|| -> Result<()> {
            let tx = self.db.transaction()?;
            index::remove_note(&tx, id)?;
            tx.commit()?;
            Ok(())
        })();
        if result.is_err() || self.dirty_index {
            self.reconcile()?;
        }
        Ok(())
    }

    pub fn empty_trash(&mut self) -> Result<usize> {
        let ids = index::trash_ids(&self.db)?;
        let mut removed = 0;
        for id in ids {
            let (path, _, deleted) = index::location(&self.db, id)?;
            if deleted.is_some() {
                files::remove_file_and_prune_trash(&self.root, &path)?;
                removed += 1;
            }
        }
        self.reconcile()?;
        Ok(removed)
    }

    fn indexed(&mut self, doc: Document, path: &Path, conflict: bool) -> Saved {
        let result = (|| -> Result<()> {
            let tx = self.db.transaction()?;
            index::put_note(&tx, &doc, path, true)?;
            tx.commit()?;
            Ok(())
        })();
        let warning = if result.is_err() || self.dirty_index {
            self.reconcile().err().map(|e| format!("Archivo escrito. Índice pendiente: {e:#}"))
        } else { None };
        Saved { doc, conflict, warning }
    }

    fn insert(&mut self, notebook: Uuid, title: String, tags: Vec<String>, body: String, conflict: bool) -> Result<Saved> {
        let now = Utc::now();
        let meta = Header { version: 1, id: Uuid::new_v4(), title, tags: files::normalized_tags(tags), created: now, modified: now };
        let path = index::book_path(&self.db, notebook)?.join(format!("{}.md", meta.id));
        let raw = files::encode(&meta, &body)?;
        let (dir, name) = files::split(&self.root, &path)?;
        files::create_file(&dir, &name, &raw)?;
        let doc = Document { meta, revision: files::digest(raw.as_bytes()), body, notebook, deleted: None };
        Ok(self.indexed(doc, &path, conflict))
    }

    pub fn create(&mut self, book: Option<Uuid>, tags: Vec<String>) -> Result<Saved> {
        self.insert(book.unwrap_or_else(inbox), "Sin título".into(), tags, String::new(), false)
    }

    pub fn duplicate(&mut self, id: Uuid) -> Result<Saved> {
        let doc = self.open_note(id)?;
        let book = if index::book_path(&self.db, doc.notebook).is_ok() { doc.notebook } else { inbox() };
        self.insert(book, format!("{} (copia)", doc.meta.title), doc.meta.tags, doc.body, false)
    }

    pub fn save(&mut self, draft: Draft) -> Result<Saved> {
        let current = self.open_note(draft.id);
        let title = if draft.title.trim().is_empty() { "Sin título".into() } else { draft.title };
        match current {
            Ok(mut doc) if doc.revision == draft.revision && doc.deleted.is_none() => {
                let (path, _, _) = index::location(&self.db, draft.id)?;
                let (dir, _) = files::split(&self.root, &path)?;
                doc.meta.title = title;
                doc.meta.tags = files::normalized_tags(draft.tags);
                doc.meta.modified = Utc::now();
                doc.body = draft.body;
                let raw = files::encode(&doc.meta, &doc.body)?;
                let conflict = files::replace(&dir, draft.id, &doc.revision, &raw)?;
                doc.revision = files::digest(raw.as_bytes());
                self.dirty_index |= conflict;
                Ok(self.indexed(doc, &path, conflict))
            }
            other => {
                let book = other.ok().map(|d| d.notebook).unwrap_or_else(inbox);
                let book = if index::book_path(&self.db, book).is_ok() { book } else { inbox() };
                self.dirty_index = true;
                self.insert(book, format!("{title} (conflicto)"), draft.tags, draft.body, true)
            }
        }
    }

    pub fn relocate(&mut self, id: Uuid, action: Relocate) -> Result<Saved> {
        let (old, origin, deleted) = index::location(&self.db, id)?;
        let mut doc = self.open_note(id)?;
        let (folder, notebook, date) = match action {
            Relocate::Trash if deleted.is_none() => {
                let timestamp = Utc::now().timestamp_millis();
                let trash = files::directory(&self.root, Path::new("trash"))?;
                let group = files::ensure_dir(&trash, &origin.to_string())?;
                files::ensure_dir(&group, &timestamp.to_string())?;
                (Path::new("trash").join(origin.to_string()).join(timestamp.to_string()), origin, Some(timestamp))
            }
            Relocate::Restore if deleted.is_some() => {
                let book = index::book_path(&self.db, origin).ok().filter(|p| files::directory(&self.root, p).is_ok());
                match book { Some(path) => (path, origin, None), None => (index::book_path(&self.db, inbox())?, inbox(), None) }
            }
            Relocate::Move(book) if deleted.is_none() => (index::book_path(&self.db, book)?, book, None),
            _ => bail!("La operación no corresponde al estado de la nota"),
        };
        let (source, name) = files::split(&self.root, &old)?;
        let path = folder.join(&name);
        if path != old {
            files::rename_new(&source, &name, &files::directory(&self.root, &folder)?, &name)?;
        }
        doc.deleted = date;
        doc.notebook = notebook;
        Ok(self.indexed(doc, &path, false))
    }

    pub fn import(&mut self, path: &Path, book: Option<Uuid>) -> Result<Saved> {
        ensure!(path.extension().is_some_and(|e| e.eq_ignore_ascii_case("md")), "Selecciona un archivo .md");
        ensure!(fs::symlink_metadata(path)?.is_file(), "Selecciona un archivo regular");
        let raw = fs::read_to_string(path)?;
        let (title, tags, body) = match files::decode(&raw) {
            Ok((header, body)) => (header.title, header.tags, body),
            Err(_) => (path.file_stem().unwrap_or_default().to_string_lossy().into_owned(), vec![], raw),
        };
        self.insert(book.unwrap_or_else(inbox), title, tags, body, false)
    }

    pub fn export(&self, doc: &Document, path: &Path) -> Result<PathBuf> {
        ensure!(path.extension().is_some_and(|e| e.eq_ignore_ascii_case("md")), "El destino debe terminar en .md");
        let parent = path.parent().context("Destino sin directorio")?;
        let dir = Dir::open_ambient_dir(parent, ambient_authority())?;
        let stem = path.file_stem().context("Nombre de archivo inválido")?.to_string_lossy();
        for n in 0..10_000 {
            let name = if n == 0 { path.file_name().unwrap().to_owned() } else { format!("{stem} ({n}).md").into() };
            match dir.symlink_metadata(&name) {
                Ok(_) => continue,
                Err(e) if e.kind() == std::io::ErrorKind::NotFound => (),
                Err(e) => return Err(e.into()),
            }
            match files::create_file(&dir, &name, &doc.body) {
                Ok(()) => return Ok(parent.join(name)),
                #[cfg(target_os = "linux")]
                Err(e) if e.downcast_ref::<rustix::io::Errno>() == Some(&rustix::io::Errno::EXIST) => continue,
                Err(e) => return Err(e),
            }
        }
        bail!("Demasiadas colisiones de nombres")
    }
}

#[derive(Deserialize)]
#[serde(rename_all="camelCase", tag="kind", content="value")]
pub enum Relocate { Trash, Restore, Move(Uuid) }
