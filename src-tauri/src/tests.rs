use super::{files, index::{self, Scope, SortOrder}, library::{inbox, Draft, Library, Relocate}};
use anyhow::Result;
use cap_std::{ambient_authority, fs::Dir};
use chrono::{Duration, Utc};
use std::{fs, path::{Path, PathBuf}};
use tempfile::TempDir;
use uuid::Uuid;

struct Fixture { temp: TempDir, data: PathBuf, cache: PathBuf }
impl Fixture {
    fn new() -> Result<Self> {
        let temp = tempfile::tempdir()?;
        Ok(Self { data: temp.path().join("data"), cache: temp.path().join("cache"), temp })
    }
    fn open(&self) -> Result<Library> { Library::open(&self.data, &self.cache) }
}
fn edit(doc: &files::Document, title: &str, body: &str) -> Draft {
    Draft { id: doc.meta.id, revision: doc.revision.clone(), title: title.into(),
        tags: vec!["té".into(), "ideas".into(), "té".into()], body: body.into() }
}

#[test]
fn rebuild_recovers_empty_books_hierarchy_tags_trash_and_search() -> Result<()> {
    let f = Fixture::new()?;
    let mut lib = f.open()?;
    let parent = lib.new_book("Proyectos".into(), None)?;
    let child = lib.new_book("Vacío".into(), Some(parent))?;
    let first = lib.create(Some(parent), vec![])?.doc;
    let title = lib.save(edit(&first, "Árbol", "hojas"))?.doc;
    let second = lib.create(Some(parent), vec![])?.doc;
    lib.save(edit(&second, "Bosque", "árbol"))?;
    let trash = lib.duplicate(title.meta.id)?.doc;
    assert_ne!(trash.meta.id, title.meta.id);
    lib.relocate(trash.meta.id, Relocate::Trash)?;
    drop(lib);
    fs::remove_file(f.cache.join("index.sqlite"))?;
    let mut lib = f.open()?;
    let catalog = index::catalog(&lib.db)?;
    assert_eq!((catalog.total, catalog.trash), (2, 1));
    assert!(catalog.books.iter().any(|b| b.id == child.to_string() && b.parent == Some(parent.to_string())));
    assert_eq!(catalog.tags, vec!["ideas", "té"]);
    let rows = index::search(&lib.db, Scope::All, "arbol".into())?;
    assert_eq!(rows.len(), 2);
    assert_eq!(rows[0].id, title.meta.id.to_string());
    assert_eq!(index::search(&lib.db, Scope::Tag("té".into()), "".into())?.len(), 2);
    assert_eq!(index::search(&lib.db, Scope::Trash, "árbol".into())?.len(), 1);
    assert_eq!(lib.open_note(title.meta.id)?.body, "hojas");
    assert_eq!(lib.relocate(trash.meta.id, Relocate::Restore)?.doc.notebook, parent);
    lib.relocate(trash.meta.id, Relocate::Move(child))?;
    assert_eq!(lib.open_note(trash.meta.id)?.notebook, child);
    Ok(())
}

#[test]
fn restores_into_inbox_after_removing_empty_origin() -> Result<()> {
    let f = Fixture::new()?;
    let mut lib = f.open()?;
    let book = lib.new_book("Temporal".into(), None)?;
    let id = lib.create(Some(book), vec![])?.doc.meta.id;
    lib.relocate(id, Relocate::Trash)?;
    let dir = f.data.join(index::book_path(&lib.db, book)?);
    fs::remove_file(dir.join("notebook.yml"))?;
    fs::remove_dir(dir)?;
    lib.reconcile()?;
    assert_eq!(lib.relocate(id, Relocate::Restore)?.doc.notebook, inbox());
    Ok(())
}

#[test]
fn external_edit_preserves_original_and_local_draft() -> Result<()> {
    let f = Fixture::new()?;
    let mut lib = f.open()?;
    let doc = lib.create(None, vec![])?.doc;
    let (path, _, _) = index::location(&lib.db, doc.meta.id)?;
    fs::write(f.data.join(path), files::encode(&doc.meta, "Edición externa")?)?;
    let result = lib.save(edit(&doc, "Local", "Edición local"))?;
    assert!(result.conflict);
    assert_ne!(result.doc.meta.id, doc.meta.id);
    assert_eq!(lib.open_note(doc.meta.id)?.body, "Edición externa");
    assert_eq!(result.doc.body, "Edición local");
    Ok(())
}

#[test]
fn interrupted_exchange_recovers_draft_once() -> Result<()> {
    let f = Fixture::new()?;
    let mut lib = f.open()?;
    let doc = lib.create(None, vec![])?.doc;
    let (path, _, _) = index::location(&lib.db, doc.meta.id)?;
    let conflict = Uuid::new_v4();
    let record = format!(".exchange.{}.{}.{}", doc.meta.id, doc.revision, conflict);
    fs::write(f.data.join(path.parent().unwrap()).join(record), files::encode(&doc.meta, "pendiente")?)?;
    drop(lib);
    let mut lib = f.open()?;
    lib.reconcile()?;
    assert_eq!(lib.open_note(conflict)?.body, "pendiente");
    assert_eq!(lib.open_note(doc.meta.id)?.body, "");
    assert_eq!(index::catalog(&lib.db)?.total, 2);
    Ok(())
}

#[cfg(target_os = "linux")]
#[test]
fn edit_between_read_and_exchange_retains_displaced_contents() -> Result<()> {
    let f = Fixture::new()?;
    let mut lib = f.open()?;
    let doc = lib.create(None, vec![])?.doc;
    let (path, _, _) = index::location(&lib.db, doc.meta.id)?;
    let dir = Dir::open_ambient_dir(f.data.join(path.parent().unwrap()), ambient_authority())?;
    fs::write(f.data.join(path), files::encode(&doc.meta, "escritura concurrente")?)?;
    assert!(files::replace(&dir, doc.meta.id, &doc.revision, &files::encode(&doc.meta, "local")?)?);
    lib.reconcile()?;
    assert_eq!(lib.open_note(doc.meta.id)?.body, "local");
    assert_eq!(index::search(&lib.db, Scope::All, "concurrente".into())?.len(), 1);
    Ok(())
}

#[test]
fn file_failure_leaves_note_intact_and_index_failure_rebuilds() -> Result<()> {
    let f = Fixture::new()?;
    let mut lib = f.open()?;
    let doc = lib.create(None, vec![])?.doc;
    let dir = Dir::open_ambient_dir(&f.data, ambient_authority())?;
    assert!(files::create_file(&dir, "notebooks".as_ref(), "collision").is_err());
    assert_eq!(lib.open_note(doc.meta.id)?.revision, doc.revision);
    lib.db.execute_batch("DROP TABLE search")?;
    let result = lib.save(edit(&doc, "Reconstruido", "persistido"))?;
    assert!(result.warning.is_none());
    assert_eq!(index::search(&lib.db, Scope::All, "persistido".into())?.len(), 1);
    Ok(())
}

#[test]
fn plain_markdown_roundtrips_bytes_and_collision_preserves_destination() -> Result<()> {
    let f = Fixture::new()?;
    let mut lib = f.open()?;
    let path = f.temp.path().join("Apuntes.md");
    let raw = "# Café\r\n\r\nTexto sin salto final";
    fs::write(&path, raw)?;
    let note = lib.import(&path, None)?.doc;
    let out = lib.export(&note, &path)?;
    assert_eq!(out.file_name().unwrap(), "Apuntes (1).md");
    assert_eq!(fs::read_to_string(out)?, raw);
    assert_eq!(fs::read_to_string(path)?, raw);
    Ok(())
}

#[cfg(unix)]
#[test]
fn symlinked_note_and_parent_cannot_write_outside_library() -> Result<()> {
    use std::os::unix::fs::symlink;
    let f = Fixture::new()?;
    let mut lib = f.open()?;
    let doc = lib.create(None, vec![])?.doc;
    let (relative, _, _) = index::location(&lib.db, doc.meta.id)?;
    let path = f.data.join(relative);
    let outside = f.temp.path().join("externo.md");
    fs::write(&outside, "intacto")?;
    fs::remove_file(&path)?;
    symlink(&outside, &path)?;
    assert!(lib.open_note(doc.meta.id).is_err());
    lib.save(edit(&doc, "Copia", "local"))?;
    assert_eq!(fs::read_to_string(outside)?, "intacto");
    let dir = Dir::open_ambient_dir(&f.data, ambient_authority())?;
    symlink(f.temp.path(), f.data.join("fuera"))?;
    assert!(files::directory(&dir, Path::new("fuera")).is_err());
    assert!(files::directory(&dir, Path::new("../")).is_err());
    Ok(())
}

#[test]
#[ignore = "Genera 3.000 archivos para la prueba de aceptación"]
fn large_library() -> Result<()> {
    let f = Fixture::new()?;
    let mut lib = f.open()?;
    let seed = lib.create(None, vec![])?.doc;
    let folder = f.data.join(index::book_path(&lib.db, inbox())?);
    for i in 1..3000 {
        let mut header = seed.meta.clone();
        header.id = Uuid::new_v4();
        header.title = format!("Nota {i}");
        fs::write(folder.join(format!("{}.md", header.id)), files::encode(&header, "biblioteca extensa")?)?;
    }
    let start = std::time::Instant::now();
    lib.reconcile()?;
    eprintln!("Reconstrucción de 3.000 archivos: {:?}", start.elapsed());
    assert_eq!(index::catalog(&lib.db)?.total, 3000);
    assert_eq!(index::search(&lib.db, Scope::All, "extensa".into())?.len(), 2999);
    Ok(())
}

#[test]
fn search_handles_punctuation_quotes_and_operators() -> Result<()> {
    let f = Fixture::new()?;
    let mut lib = f.open()?;
    let doc = lib.create(None, vec![])?.doc;
    lib.save(edit(&doc, "Árbol", "nota NOT OR"))?;
    assert!(index::search(&lib.db, Scope::All, "---".into())?.is_empty());
    assert!(index::search(&lib.db, Scope::All, "\"".into())?.is_empty());
    assert_eq!(index::search(&lib.db, Scope::All, "¿árbol?".into())?.len(), 1);
    assert_eq!(index::search(&lib.db, Scope::All, "NOT OR".into())?.len(), 1);
    Ok(())
}

#[cfg(not(target_os = "linux"))]
#[test]
fn failed_replace_cleans_up_exchange_record() -> Result<()> {
    let f = Fixture::new()?;
    let mut lib = f.open()?;
    let doc = lib.create(None, vec![])?.doc;
    let (path, _, _) = index::location(&lib.db, doc.meta.id)?;
    let notebook = path.parent().unwrap();
    fs::write(f.data.join(&path), files::encode(&doc.meta, "edición externa")?)?;
    let dir = Dir::open_ambient_dir(f.data.join(notebook), ambient_authority())?;
    assert!(files::replace(&dir, doc.meta.id, &doc.revision, &files::encode(&doc.meta, "local")?).is_err());
    for entry in fs::read_dir(f.data.join(notebook))? {
        let name = entry?.file_name().to_string_lossy().into_owned();
        assert!(!name.starts_with(".exchange."), "Quedó registro temporal: {name}");
    }
    Ok(())
}

#[test]
fn book_counts_rename_and_delete_empty_book() -> Result<()> {
    let f = Fixture::new()?;
    let mut lib = f.open()?;
    let parent = lib.new_book("Proyectos".into(), None)?;
    let child = lib.new_book("Sub".into(), Some(parent))?;
    let note = lib.create(Some(parent), vec![])?.doc;
    let catalog = index::catalog(&lib.db)?;
    assert_eq!(catalog.books.iter().find(|b| b.id == parent.to_string()).unwrap().count, 1);
    assert_eq!(catalog.books.iter().find(|b| b.id == child.to_string()).unwrap().count, 0);

    lib.relocate(note.meta.id, Relocate::Trash)?;
    assert_eq!(index::catalog(&lib.db)?.books.iter().find(|b| b.id == parent.to_string()).unwrap().count, 0);

    lib.rename_book(parent, "Archivo".into())?;
    assert_eq!(index::catalog(&lib.db)?.books.iter().find(|b| b.id == parent.to_string()).unwrap().name, "Archivo");
    drop(lib);
    fs::remove_file(f.cache.join("index.sqlite"))?;
    let mut lib = f.open()?;
    assert_eq!(index::catalog(&lib.db)?.books.iter().find(|b| b.id == parent.to_string()).unwrap().name, "Archivo");

    assert!(lib.rename_book(inbox(), "Otro".into()).is_err());
    assert!(lib.delete_book(inbox()).is_err());
    assert!(lib.delete_book(parent).is_err());

    let child_path = f.data.join(index::book_path(&lib.db, child)?);
    let parent_path = f.data.join(index::book_path(&lib.db, parent)?);
    lib.delete_book(child)?;
    lib.delete_book(parent)?;
    assert!(!child_path.exists());
    assert!(!parent_path.exists());
    let books = index::catalog(&lib.db)?.books;
    assert!(!books.iter().any(|b| b.id == child.to_string() || b.id == parent.to_string()));
    Ok(())
}

#[test]
fn purge_note_and_empty_trash_remove_files_and_clean_index() -> Result<()> {
    let f = Fixture::new()?;
    let mut lib = f.open()?;
    let active = lib.create(None, vec![])?.doc;
    let first = lib.create(None, vec![])?.doc;
    let second = lib.create(None, vec![])?.doc;
    assert!(lib.purge_note(active.meta.id).is_err());

    lib.relocate(first.meta.id, Relocate::Trash)?;
    lib.relocate(second.meta.id, Relocate::Trash)?;
    let (first_path, _, _) = index::location(&lib.db, first.meta.id)?;
    lib.purge_note(first.meta.id)?;
    assert!(!f.data.join(first_path).exists());
    assert!(lib.open_note(first.meta.id).is_err());
    assert_eq!(index::catalog(&lib.db)?.trash, 1);

    let third = lib.create(None, vec![])?.doc;
    lib.relocate(third.meta.id, Relocate::Trash)?;
    assert_eq!(index::catalog(&lib.db)?.trash, 2);
    let removed = lib.empty_trash()?;
    assert_eq!(removed, 2);
    let catalog = index::catalog(&lib.db)?;
    assert_eq!((catalog.total, catalog.trash), (1, 0));
    assert!(lib.open_note(active.meta.id).is_ok());
    assert!(fs::read_dir(f.data.join("trash"))?.next().is_none());
    Ok(())
}

#[test]
fn search_orders_by_modified_created_and_title() -> Result<()> {
    let f = Fixture::new()?;
    let mut lib = f.open()?;
    let base = Utc::now();
    let specs = [
        ("Zeta", base - Duration::hours(3), base - Duration::hours(1)),
        ("Árbol", base - Duration::hours(2), base - Duration::hours(3)),
        ("Beta", base - Duration::hours(1), base - Duration::hours(2)),
    ];
    let folder = f.data.join(index::book_path(&lib.db, inbox())?);
    let mut ids = Vec::new();
    for (title, created, modified) in specs {
        let id = Uuid::new_v4();
        let header = files::Header {
            version: 1,
            id,
            title: title.into(),
            tags: vec![],
            created,
            modified,
        };
        fs::write(folder.join(format!("{id}.md")), files::encode(&header, "cuerpo")?)?;
        ids.push(id.to_string());
    }
    lib.reconcile()?;

    let by_title = index::search_sorted(&lib.db, Scope::All, String::new(), SortOrder::Title)?;
    assert_eq!(by_title.iter().map(|r| r.title.as_str()).collect::<Vec<_>>(), vec!["Beta", "Zeta", "Árbol"]);

    let by_created = index::search_sorted(&lib.db, Scope::All, String::new(), SortOrder::Created)?;
    assert_eq!(by_created.iter().map(|r| r.id.as_str()).collect::<Vec<_>>(), vec![ids[2].as_str(), ids[1].as_str(), ids[0].as_str()]);

    let by_modified = index::search_sorted(&lib.db, Scope::All, String::new(), SortOrder::Modified)?;
    assert_eq!(by_modified.iter().map(|r| r.id.as_str()).collect::<Vec<_>>(), vec![ids[0].as_str(), ids[2].as_str(), ids[1].as_str()]);
    Ok(())
}
