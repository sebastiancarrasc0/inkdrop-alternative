use anyhow::{anyhow, bail, ensure, Context, Result};
use cap_std::fs::{Dir, OpenOptions};
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use std::{ffi::OsStr, io::Write, path::{Component, Path, PathBuf}};
use uuid::Uuid;

pub const INBOX: &str = "00000000-0000-4000-8000-000000000001";

#[derive(Clone, Serialize, Deserialize)]
pub struct Header {
    pub version: u8,
    pub id: Uuid,
    pub title: String,
    pub tags: Vec<String>,
    pub created: DateTime<Utc>,
    pub modified: DateTime<Utc>,
}

#[derive(Clone, Serialize, Deserialize)]
pub struct Notebook {
    pub id: Uuid,
    pub name: String,
}

#[derive(Clone, Serialize)]
pub struct Document {
    #[serde(flatten)]
    pub meta: Header,
    pub body: String,
    pub revision: String,
    pub notebook: Uuid,
    pub deleted: Option<i64>,
}

pub fn digest(bytes: &[u8]) -> String { blake3::hash(bytes).to_hex().to_string() }

pub fn decode(raw: &str) -> Result<(Header, String)> {
    let first = raw.find('\n').context("Falta la cabecera YAML")?;
    ensure!(raw[..first].trim_end_matches('\r') == "---", "Cabecera YAML inválida");
    let mut pos = first + 1;
    for line in raw[pos..].split_inclusive('\n') {
        let end = pos + line.len();
        if line.trim_end_matches(['\r', '\n']) == "---" {
            let header: Header = serde_yaml::from_str(&raw[first + 1..pos])?;
            ensure!(header.version == 1, "Versión de nota desconocida");
            return Ok((header, raw[end..].to_owned()));
        }
        pos = end;
    }
    bail!("Cabecera YAML incompleta")
}

pub fn encode(header: &Header, body: &str) -> Result<String> {
    Ok(format!("---\n{}---\n{}", serde_yaml::to_string(header)?, body))
}

pub fn normalized_tags(tags: Vec<String>) -> Vec<String> {
    let mut result: Vec<_> = tags.iter().map(|t| t.trim().to_owned()).filter(|t| !t.is_empty()).collect();
    result.sort();
    result.dedup();
    result
}

// Each component is opened relative to a directory capability. Recheck indexed
// paths on use because the desktop file manager can change them between calls.
pub fn directory(root: &Dir, path: &Path) -> Result<Dir> {
    let mut dir = root.try_clone()?;
    for part in path.components() {
        let Component::Normal(name) = part else { bail!("Ruta relativa inválida") };
        ensure!(dir.symlink_metadata(name)?.is_dir(), "Directorio inválido: {:?}", name);
        dir = dir.open_dir(name)?;
    }
    Ok(dir)
}

pub fn split(root: &Dir, path: &Path) -> Result<(Dir, std::ffi::OsString)> {
    Ok((directory(root, path.parent().context("Ruta sin padre")?)?,
        path.file_name().context("Ruta sin nombre")?.to_owned()))
}

pub fn read(root: &Dir, path: &Path) -> Result<String> {
    let (dir, name) = split(root, path)?;
    ensure!(dir.symlink_metadata(&name)?.is_file(), "Se esperaba un archivo regular");
    Ok(dir.read_to_string(name)?)
}

pub fn sync(dir: &Dir) -> Result<()> {
    #[cfg(target_os = "linux")]
    {
        use rustix::fs::{fsync, openat, Mode, OFlags};
        let readable = openat(dir, ".", OFlags::RDONLY | OFlags::DIRECTORY | OFlags::CLOEXEC, Mode::empty())?;
        fsync(readable)?;
    }
    #[cfg(all(unix, not(target_os = "linux")))]
    dir.open(".")?.sync_all()?;
    Ok(())
}

pub fn ensure_dir(dir: &Dir, name: &str) -> Result<Dir> {
    match dir.create_dir(name) {
        Ok(()) => sync(dir)?,
        Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => (),
        Err(e) => return Err(e.into()),
    }
    directory(dir, Path::new(name))
}

pub fn rename_new(from: &Dir, old: &OsStr, to: &Dir, new: &OsStr) -> Result<()> {
    #[cfg(target_os = "linux")]
    rustix::fs::renameat_with(from, old, to, new, rustix::fs::RenameFlags::NOREPLACE)?;
    #[cfg(not(target_os = "linux"))]
    {
        ensure!(matches!(to.symlink_metadata(new), Err(e) if e.kind() == std::io::ErrorKind::NotFound), "El destino ya existe");
        from.rename(old, to, new)?;
    }
    sync(to)?;
    sync(from)
}

fn stage(dir: &Dir, bytes: &[u8]) -> Result<String> {
    let name = format!(".writing-{}", Uuid::new_v4());
    let mut options = OpenOptions::new();
    options.write(true).create_new(true);
    let mut file = dir.open_with(&name, &options)?;
    if let Err(e) = file.write_all(bytes).and_then(|_| file.sync_all()) {
        drop(file);
        let _ = dir.remove_file(&name);
        return Err(e.into());
    }
    Ok(name)
}

pub fn create_file(dir: &Dir, name: &OsStr, raw: &str) -> Result<()> {
    let tmp = stage(dir, raw.as_bytes())?;
    let result = rename_new(dir, tmp.as_ref(), dir, name);
    if result.is_err() { let _ = dir.remove_file(&tmp); }
    result
}

// An interrupted exchange leaves a durable recovery record in the same notebook.
// Its fixed conflict UUID also makes replay idempotent after a second crash.
pub fn recover(dir: &Dir, record: &str) -> Result<bool> {
    let parts: Vec<_> = record.split('.').collect();
    ensure!(parts.len() == 5 && parts[1] == "exchange", "Registro de recuperación inválido");
    let id = Uuid::parse_str(parts[2])?;
    let conflict = Uuid::parse_str(parts[4])?;
    let staged = read(dir, Path::new(record))?;
    let target = format!("{id}.md");
    let changed = match dir.symlink_metadata(&target) {
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => true,
        Err(e) => return Err(e.into()),
        Ok(_) => digest(staged.as_bytes()) != parts[3] && staged != read(dir, Path::new(&target))?,
    };
    if changed {
        let (mut header, body) = decode(&staged).unwrap_or_else(|_| {
            // Stable metadata lets a second recovery verify this same copy.
            let date = DateTime::<Utc>::UNIX_EPOCH;
            (Header { version: 1, id, title: "Edición externa".into(), tags: vec![], created: date, modified: date }, staged.clone())
        });
        header.id = conflict;
        header.title.push_str(" (conflicto)");
        let name = format!("{conflict}.md");
        let raw = encode(&header, &body)?;
        match read(dir, Path::new(&name)) {
            Ok(existing) => ensure!(existing == raw, "La copia recuperada fue modificada"),
            Err(_) => create_file(dir, name.as_ref(), &raw)?,
        }
    }
    dir.remove_file(record)?;
    sync(dir)?;
    Ok(changed)
}

pub fn replace(dir: &Dir, id: Uuid, base: &str, raw: &str) -> Result<bool> {
    let target = format!("{id}.md");
    let tmp = stage(dir, raw.as_bytes())?;
    let record = format!(".exchange.{id}.{base}.{}", Uuid::new_v4());
    rename_new(dir, tmp.as_ref(), dir, record.as_ref())?;
    #[cfg(target_os = "linux")]
    {
        if let Err(e) = rustix::fs::renameat_with(dir, record.as_str(), dir, target.as_str(), rustix::fs::RenameFlags::EXCHANGE) {
            let _ = dir.remove_file(&record);
            return Err(e.into());
        }
        sync(dir)?;
        recover(dir, &record)
    }
    #[cfg(not(target_os = "linux"))]
    {
        let result = (|| -> Result<bool> {
            ensure!(digest(read(dir, Path::new(&target))?.as_bytes()) == base, "El archivo cambió durante el guardado");
            dir.rename(&record, dir, &target)?;
            sync(dir)?;
            Ok(false)
        })();
        if result.is_err() {
            let _ = dir.remove_file(&record);
        }
        result
    }
}

pub fn notebook_file(root: &Dir, parent: &Path, notebook: &Notebook) -> Result<PathBuf> {
    let dir = directory(root, parent)?;
    let tmp = format!(".new-{}", Uuid::new_v4());
    let staged = ensure_dir(&dir, &tmp)?;
    create_file(&staged, "notebook.yml".as_ref(), &serde_yaml::to_string(notebook)?)?;
    let name = notebook.id.to_string();
    rename_new(&dir, tmp.as_ref(), &dir, name.as_ref())?;
    Ok(parent.join(name))
}

pub fn write_manifest(dir: &Dir, notebook: &Notebook) -> Result<()> {
    ensure!(dir.symlink_metadata("notebook.yml")?.is_file(), "Manifiesto inválido");
    let raw = serde_yaml::to_string(notebook)?;
    let tmp = stage(dir, raw.as_bytes())?;
    if let Err(e) = dir.rename(&tmp, dir, "notebook.yml") {
        let _ = dir.remove_file(&tmp);
        return Err(e.into());
    }
    sync(dir)
}

pub fn remove_empty_book(root: &Dir, path: &Path) -> Result<()> {
    let dir = directory(root, path)?;
    for item in dir.entries()? {
        let entry = item?;
        if entry.file_name() != OsStr::new("notebook.yml") {
            bail!("Vacía el notebook y elimina sus sub-notebooks antes de borrarlo");
        }
    }
    if let Ok(meta) = dir.symlink_metadata("notebook.yml") {
        ensure!(meta.is_file(), "Manifiesto inválido");
        dir.remove_file("notebook.yml")?;
    }
    drop(dir);
    let (parent, name) = split(root, path)?;
    parent.remove_dir(&name)?;
    sync(&parent)
}

pub fn remove_file_and_prune_trash(root: &Dir, path: &Path) -> Result<()> {
    ensure!(path.starts_with("trash"), "Solo se pueden eliminar definitivamente notas en papelera");
    let (dir, name) = split(root, path)?;
    ensure!(dir.symlink_metadata(&name)?.is_file(), "Se esperaba un archivo regular");
    dir.remove_file(&name)?;
    sync(&dir)?;
    drop(dir);
    let mut cursor = path.parent();
    while let Some(folder) = cursor {
        if folder == Path::new("trash") || !folder.starts_with("trash") {
            break;
        }
        let (parent, folder_name) = split(root, folder)?;
        if parent.remove_dir(&folder_name).is_err() {
            break;
        }
        let _ = sync(&parent);
        cursor = folder.parent();
    }
    Ok(())
}

pub fn checked_document(root: &Dir, path: &Path, notebook: Uuid, deleted: Option<i64>) -> Result<Document> {
    let raw = read(root, path).with_context(|| format!("No se pudo leer {}", path.display()))?;
    let (meta, body) = decode(&raw).with_context(|| format!("Cabecera inválida en {}", path.display()))?;
    let id = path.file_stem().and_then(OsStr::to_str).ok_or_else(|| anyhow!("Nombre inválido"))?;
    ensure!(Uuid::parse_str(id)? == meta.id, "El UUID de {} difiere de su cabecera", path.display());
    Ok(Document { meta, body, revision: digest(raw.as_bytes()), notebook, deleted })
}
