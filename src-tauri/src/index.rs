use crate::files::{self, Document, Notebook};
use anyhow::{ensure, Context, Result};
use cap_std::fs::Dir;
use rusqlite::{params, Connection, Transaction};
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use uuid::Uuid;

fn relative(path: &Path) -> Result<&str> { path.to_str().context("Ruta sin codificación UTF-8") }

pub fn put_book(tx: &Transaction, n: &Notebook, parent: Option<Uuid>, path: &Path) -> Result<()> {
    tx.execute("INSERT INTO notebooks VALUES(?1,?2,?3,?4)",
        params![n.id.to_string(), n.name, parent.map(|p| p.to_string()), relative(path)?])?;
    Ok(())
}

pub fn put_note(tx: &Transaction, doc: &Document, path: &Path, update: bool) -> Result<()> {
    let id = doc.meta.id.to_string();
    if update {
        tx.execute("DELETE FROM notes WHERE id=?1", [&id])?;
        tx.execute("DELETE FROM note_tags WHERE note=?1", [&id])?;
        tx.execute("DELETE FROM search WHERE id=?1", [&id])?;
    }
    let excerpt: String = doc.body.trim_start().chars().take(150).map(|c| if c.is_whitespace() {' '} else {c}).collect();
    tx.execute("INSERT INTO notes VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9)", params![id,
        doc.notebook.to_string(), relative(path)?, doc.revision, doc.meta.title, excerpt,
        doc.meta.created.to_rfc3339_opts(chrono::SecondsFormat::Nanos, true),
        doc.meta.modified.to_rfc3339_opts(chrono::SecondsFormat::Nanos, true), doc.deleted])?;
    tx.execute("INSERT INTO search VALUES(?1,?2,?3)", params![id, doc.meta.title, doc.body])?;
    for tag in &doc.meta.tags {
        tx.execute("INSERT OR IGNORE INTO tags VALUES(?1)", [tag])?;
        tx.execute("INSERT OR IGNORE INTO note_tags VALUES(?1,?2)", params![id, tag])?;
    }
    if update {
        tx.execute("DELETE FROM tags WHERE NOT EXISTS(SELECT 1 FROM note_tags WHERE tag=tags.name)", [])?;
    }
    Ok(())
}

fn walk(root: &Dir, path: &Path, parent: Option<Uuid>, tx: &Transaction) -> Result<()> {
    let dir = files::directory(root, path)?;
    let current = if path == Path::new("notebooks") { None } else {
        let book: Notebook = serde_yaml::from_str(&files::read(&dir, Path::new("notebook.yml"))?)
            .with_context(|| format!("Manifiesto inválido en {}", path.display()))?;
        put_book(tx, &book, parent, path)?;
        Some(book.id)
    };
    for item in dir.entries()? {
        let entry = item?;
        if entry.file_type()?.is_file() {
            if let Some(name) = entry.file_name().to_str().filter(|s| s.starts_with(".exchange.")) {
                files::recover(&dir, name)?;
            }
        }
    }
    for item in dir.entries()? {
        let entry = item?;
        if entry.file_name().to_string_lossy().starts_with('.') { continue }
        let child = path.join(entry.file_name());
        let kind = entry.file_type()?;
        if kind.is_dir() { walk(root, &child, current, tx)?; }
        else if kind.is_file() && child.extension().is_some_and(|e| e == "md") {
            let doc = files::checked_document(root, &child, current.context("Nota fuera de un notebook")?, None)?;
            put_note(tx, &doc, &child, false)?;
        }
    }
    Ok(())
}

pub fn populate(root: &Dir, db: &mut Connection) -> Result<()> {
    let tx = db.transaction()?;
    tx.execute_batch(include_str!("schema.sql"))?;
    walk(root, Path::new("notebooks"), None, &tx)?;
    let trash = files::directory(root, Path::new("trash"))?;
    for item in trash.entries()? {
        let entry = item?;
        if !entry.file_type()?.is_dir() { continue }
        let origin = Uuid::parse_str(&entry.file_name().to_string_lossy())?;
        let trash_path = Path::new("trash").join(entry.file_name());
        for item in files::directory(root, &trash_path)?.entries()? {
            let date = item?;
            if !date.file_type()?.is_dir() { continue }
            let deleted: i64 = date.file_name().to_string_lossy().parse()?;
            let folder = trash_path.join(date.file_name());
            for item in files::directory(root, &folder)?.entries()? {
                let note = item?;
                let path = folder.join(note.file_name());
                if note.file_type()?.is_file() && path.extension().is_some_and(|e| e == "md") {
                    put_note(&tx, &files::checked_document(root, &path, origin, Some(deleted))?, &path, false)?;
                }
            }
        }
    }
    tx.commit()?;
    Ok(())
}

#[derive(Serialize)]
pub struct BookRow { pub id: String, pub name: String, pub parent: Option<String>, pub count: i64 }
#[derive(Serialize)]
pub struct Catalog { pub books: Vec<BookRow>, pub tags: Vec<String>, pub total: i64, pub trash: i64 }
pub fn catalog(db: &Connection) -> Result<Catalog> {
    let mut q = db.prepare("SELECT b.id,b.name,b.parent,(SELECT count(*) FROM notes n WHERE n.notebook=b.id AND n.deleted IS NULL) FROM notebooks b ORDER BY b.name COLLATE NOCASE,b.id")?;
    let books = q.query_map([], |r| Ok(BookRow { id:r.get(0)?, name:r.get(1)?, parent:r.get(2)?, count:r.get(3)? }))?.collect::<rusqlite::Result<_>>()?;
    let mut q = db.prepare("SELECT DISTINCT t.tag FROM note_tags t JOIN notes n ON n.id=t.note WHERE n.deleted IS NULL ORDER BY t.tag COLLATE NOCASE")?;
    let tags = q.query_map([], |r| r.get(0))?.collect::<rusqlite::Result<_>>()?;
    let (total, trash) = db.query_row("SELECT count(*) FILTER(WHERE deleted IS NULL),count(deleted) FROM notes", [], |r| Ok((r.get(0)?,r.get(1)?)))?;
    Ok(Catalog { books, tags, total, trash })
}

pub fn remove_note(tx: &Transaction, id: Uuid) -> Result<()> {
    let id = id.to_string();
    tx.execute("DELETE FROM notes WHERE id=?1", [&id])?;
    tx.execute("DELETE FROM note_tags WHERE note=?1", [&id])?;
    tx.execute("DELETE FROM search WHERE id=?1", [&id])?;
    tx.execute("DELETE FROM tags WHERE NOT EXISTS(SELECT 1 FROM note_tags WHERE tag=tags.name)", [])?;
    Ok(())
}

pub fn book_is_empty(db: &Connection, id: Uuid) -> Result<bool> {
    let id = id.to_string();
    let count: i64 = db.query_row(
        "SELECT (SELECT count(*) FROM notebooks WHERE parent=?1) + (SELECT count(*) FROM notes WHERE notebook=?1 AND deleted IS NULL)",
        [&id],
        |r| r.get(0),
    )?;
    Ok(count == 0)
}

pub fn trash_ids(db: &Connection) -> Result<Vec<Uuid>> {
    let mut q = db.prepare("SELECT id FROM notes WHERE deleted IS NOT NULL")?;
    let ids = q.query_map([], |r| r.get::<_, String>(0))?.collect::<rusqlite::Result<Vec<_>>>()?;
    ids.into_iter().map(|s| Ok(Uuid::parse_str(&s)?)).collect()
}

#[derive(Deserialize)]
#[serde(tag="kind",content="value",rename_all="camelCase")]
pub enum Scope { All, Notebook(Uuid), Tag(String), Trash }
#[derive(Clone, Copy, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum SortOrder { #[default] Modified, Created, Title }
#[derive(Serialize)]
pub struct Row { pub id: String, pub title: String, pub excerpt: String, pub modified: String }
pub fn search(db: &Connection, scope: Scope, query: String) -> Result<Vec<Row>> {
    search_sorted(db, scope, query, SortOrder::Modified)
}
pub fn search_sorted(db: &Connection, scope: Scope, query: String, sort: SortOrder) -> Result<Vec<Row>> {
    let trimmed = query.trim();
    let terms = trimmed
        .split(|c: char| !c.is_alphanumeric())
        .filter(|s| !s.is_empty())
        .map(|s| format!("\"{s}\"*"))
        .collect::<Vec<_>>()
        .join(" AND ");
    if !trimmed.is_empty() && terms.is_empty() {
        return Ok(Vec::new());
    }
    let (filter, value) = match scope {
        Scope::All => ("deleted IS NULL", String::new()),
        Scope::Trash => ("deleted IS NOT NULL", String::new()),
        Scope::Notebook(n) => ("deleted IS NULL AND notebook=:value", n.to_string()),
        Scope::Tag(t) => ("deleted IS NULL AND EXISTS(SELECT 1 FROM note_tags WHERE note=n.id AND tag=:value)", t),
    };
    let (join, order) = if terms.is_empty() { ("", "") } else {
        ("JOIN search ON search.id=n.id AND search MATCH :terms", "bm25(search,0,8,1),")
    };
    let secondary = match sort {
        SortOrder::Modified => "n.modified DESC,n.id",
        SortOrder::Created => "n.created DESC,n.id",
        SortOrder::Title => "n.title COLLATE NOCASE ASC,n.id",
    };
    let mut q = db.prepare(&format!("SELECT n.id,n.title,n.excerpt,n.modified FROM notes n {join} WHERE {filter} ORDER BY {order} {secondary}"))?;
    if let Some(i) = q.parameter_index(":terms")? { q.raw_bind_parameter(i, terms)? }
    if let Some(i) = q.parameter_index(":value")? { q.raw_bind_parameter(i, value)? }
    let mut rows = q.raw_query();
    let mut result = Vec::new();
    while let Some(r) = rows.next()? {
        result.push(Row { id:r.get(0)?, title:r.get(1)?, excerpt:r.get(2)?, modified:r.get(3)? });
    }
    Ok(result)
}

pub fn book_path(db: &Connection, id: Uuid) -> Result<PathBuf> {
    let path: String = db.query_row("SELECT path FROM notebooks WHERE id=?1", [id.to_string()], |r| r.get(0))?;
    Ok(path.into())
}
pub fn location(db: &Connection, id: Uuid) -> Result<(PathBuf, Uuid, Option<i64>)> {
    let (p, n, d): (String, String, Option<i64>) = db.query_row("SELECT path,notebook,deleted FROM notes WHERE id=?1",
        [id.to_string()], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?;
    let path = PathBuf::from(p);
    ensure!(path.file_stem().and_then(|s| s.to_str()) == Some(id.to_string().as_str()), "Índice inconsistente");
    Ok((path, Uuid::parse_str(&n)?, d))
}
