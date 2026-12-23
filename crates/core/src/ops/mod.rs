//! File actions. The rule for all of them: at every moment, each file is complete in at
//! least one place, and nothing is replaced unless the user chose that.

mod copy;
pub mod link;
pub mod names;
mod rename;

use crate::bin::{Bin, Ticket};
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU32, Ordering};
use std::{fmt, fs, io};

/// A moment where a file action can be watched or stopped.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Step {
    Rename,
    /// This many more bytes were copied.
    Write(u64),
    Flush,
    Compare,
    /// The finished copy is about to get its real name.
    Place,
    RemoveOriginal,
}

/// Called before each step. An error stops the action there, which is how cancel works and
/// how the tests create a full disk or a crash at an exact moment.
pub trait Watch: Sync {
    fn step(&self, _step: Step, _path: &Path) -> io::Result<()> {
        Ok(())
    }
}

/// Watches nothing.
impl Watch for () {}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum OnClash {
    /// Stop, so the window can ask.
    Ask,
    KeepBoth,
    /// The old item goes to the bin first.
    Replace,
}

/// What happened, with enough detail to undo it.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Done {
    Created(PathBuf),
    Copied { to: PathBuf },
    Moved { from: PathBuf, to: PathBuf },
    Binned { from: PathBuf, ticket: Ticket },
}

#[derive(Debug)]
pub enum Problem {
    /// Something with this name is already there.
    Clash(PathBuf),
    /// The request makes no sense, in words for the user.
    Refused(&'static str),
    Io {
        path: PathBuf,
        error: io::Error,
    },
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum ProblemKind {
    Clash,
    Refused,
    Missing,
    NoPermission,
    InUse,
    Full,
    Cancelled,
    Other,
}

impl Problem {
    pub fn kind(&self) -> ProblemKind {
        use io::ErrorKind as E;
        let error = match self {
            Problem::Clash(_) => return ProblemKind::Clash,
            Problem::Refused(_) => return ProblemKind::Refused,
            Problem::Io { error, .. } => error,
        };
        // ERROR_SHARING_VIOLATION and ERROR_LOCK_VIOLATION have no ErrorKind of their own.
        if cfg!(windows) && matches!(error.raw_os_error(), Some(32 | 33)) {
            return ProblemKind::InUse;
        }
        match error.kind() {
            E::NotFound => ProblemKind::Missing,
            E::PermissionDenied | E::ReadOnlyFilesystem => ProblemKind::NoPermission,
            E::ResourceBusy | E::ExecutableFileBusy => ProblemKind::InUse,
            E::StorageFull | E::QuotaExceeded | E::FileTooLarge => ProblemKind::Full,
            E::Interrupted => ProblemKind::Cancelled,
            _ => ProblemKind::Other,
        }
    }
}

impl fmt::Display for Problem {
    fn fmt(&self, out: &mut fmt::Formatter) -> fmt::Result {
        match self {
            Problem::Clash(path) => write!(out, "{} already exists.", path.display()),
            Problem::Refused(why) => out.write_str(why),
            Problem::Io { path, error } => write!(out, "{}: {error}", path.display()),
        }
    }
}

impl std::error::Error for Problem {}

type Result<T> = std::result::Result<T, Problem>;

fn at(path: &Path) -> impl FnOnce(io::Error) -> Problem + '_ {
    move |error| match error.kind() {
        io::ErrorKind::AlreadyExists => Problem::Clash(path.to_path_buf()),
        _ => Problem::Io { path: path.to_path_buf(), error },
    }
}

pub fn new_folder(parent: &Path, name: &str) -> Result<Done> {
    names::check(name).map_err(Problem::Refused)?;
    let path = parent.join(name);
    fs::create_dir(&path).map_err(at(&path))?;
    Ok(Done::Created(path))
}

pub fn rename(path: &Path, name: &str) -> Result<Done> {
    names::check(name).map_err(Problem::Refused)?;
    let to = path.with_file_name(name);
    rename::no_replace(path, &to).map_err(at(&to))?;
    Ok(Done::Moved { from: path.to_path_buf(), to })
}

pub fn duplicate(path: &Path, watch: &dyn Watch) -> Result<Done> {
    loop {
        let to = names::duplicate(path);
        match copy_to(path, &to, watch) {
            // Another program took the name in between.
            Err(Problem::Clash(_)) => {}
            result => return result.map(|()| Done::Copied { to }),
        }
    }
}

pub fn delete(path: &Path, bin: &dyn Bin) -> Result<Done> {
    if path.parent().is_none() || path.file_name().is_none() {
        return Err(Problem::Refused("A whole drive cannot be deleted."));
    }
    let ticket = bin.put(path).map_err(at(path))?;
    Ok(Done::Binned { from: path.to_path_buf(), ticket })
}

/// Copies an item into `folder`. The list holds the replaced item first, when there was one.
pub fn copy_into(
    item: &Path,
    folder: &Path,
    clash: OnClash,
    bin: &dyn Bin,
    watch: &dyn Watch,
) -> Result<Vec<Done>> {
    let to = destination(item, folder)?;
    if same_item(item, &to) {
        return Ok(vec![duplicate(item, watch)?]);
    }
    place(&to, clash, bin, |to| copy_to(item, to, watch).map(|()| Done::Copied { to: to.to_path_buf() }))
}

/// Moves an item into `folder`.
pub fn move_into(
    item: &Path,
    folder: &Path,
    clash: OnClash,
    bin: &dyn Bin,
    watch: &dyn Watch,
) -> Result<Vec<Done>> {
    let to = destination(item, folder)?;
    if same_item(item, &to) {
        return Ok(vec![]);
    }
    place(&to, clash, bin, |to| {
        move_to(item, to, watch).map(|()| Done::Moved { from: item.to_path_buf(), to: to.to_path_buf() })
    })
}

/// Reverses one action. Never replaces anything and never deletes for good.
pub fn undo(done: &Done, bin: &dyn Bin, watch: &dyn Watch) -> Result<()> {
    match done {
        Done::Created(path) | Done::Copied { to: path } => bin.put(path).map(drop).map_err(at(path)),
        Done::Moved { from, to } => move_to(to, from, watch),
        Done::Binned { from, ticket } => bin.restore(ticket).map_err(at(from)),
    }
}

fn destination(item: &Path, folder: &Path) -> Result<PathBuf> {
    let name = item.file_name().ok_or(Problem::Refused("A whole drive cannot be moved or copied."))?;
    let real_folder = folder.canonicalize().map_err(at(folder))?;
    let meta = item.symlink_metadata().map_err(at(item))?;
    if meta.is_dir() && !crate::listing::is_link(&meta) {
        let real_item = item.canonicalize().map_err(at(item))?;
        if real_folder.starts_with(real_item) {
            return Err(Problem::Refused("A folder cannot go inside itself."));
        }
    }
    Ok(folder.join(name))
}

/// True when both paths name the same place, however they are written.
fn same_item(a: &Path, b: &Path) -> bool {
    let place = |path: &Path| Some((path.parent()?.canonicalize().ok()?, path.file_name()?.to_owned()));
    a == b || place(a).is_some_and(|a| Some(a) == place(b))
}

fn place(to: &Path, clash: OnClash, bin: &dyn Bin, put: impl Fn(&Path) -> Result<Done>) -> Result<Vec<Done>> {
    match put(to) {
        Err(Problem::Clash(_)) if clash == OnClash::KeepBoth => loop {
            match put(&names::next_free(to)) {
                Err(Problem::Clash(_)) => {}
                result => return Ok(vec![result?]),
            }
        },
        Err(Problem::Clash(_)) if clash == OnClash::Replace => {
            let old = delete(to, bin)?;
            match put(to) {
                Ok(new) => Ok(vec![old, new]),
                Err(problem) => {
                    // Put the old item back. If that fails too, it is still safe in the bin.
                    let _ = undo(&old, bin, &());
                    Err(problem)
                }
            }
        }
        result => Ok(vec![result?]),
    }
}

fn move_to(from: &Path, to: &Path, watch: &dyn Watch) -> Result<()> {
    let renamed = watch.step(Step::Rename, from).and_then(|()| rename::no_replace(from, to));
    match renamed {
        Err(error) if error.kind() == io::ErrorKind::CrossesDevices => {
            let copied = copy_then_place(from, to, true, watch)?;
            copy::remove_originals(&copied, watch).map_err(at(from))
        }
        // The missing file is the source or the target's folder, not a clash on `to`.
        Err(error) if error.kind() == io::ErrorKind::NotFound => Err(at(from)(error)),
        result => result.map_err(at(to)),
    }
}

fn copy_to(from: &Path, to: &Path, watch: &dyn Watch) -> Result<()> {
    copy_then_place(from, to, false, watch).map(drop)
}

/// Builds the whole copy under a temporary name, then gives it the real name in one step, so
/// a half-made copy never looks finished.
fn copy_then_place(from: &Path, to: &Path, verify: bool, watch: &dyn Watch) -> Result<copy::Copied> {
    if names::exists(to) {
        return Err(Problem::Clash(to.to_path_buf()));
    }
    let part = part_name(to);
    let mut copied = copy::Copied::default();
    let result = copy::tree(from, &part, verify, watch, &mut copied);
    result
        .map_err(|error| Problem::Io { path: copied.now.clone(), error })
        .and_then(|()| {
            watch.step(Step::Place, to).and_then(|()| rename::no_replace(&part, to)).map_err(at(to))
        })
        .inspect_err(|_| copy::discard(&part))?;
    Ok(copied)
}

pub const PART_PREFIX: &str = ".kaiju-part-";

fn part_name(to: &Path) -> PathBuf {
    static NEXT: AtomicU32 = AtomicU32::new(0);
    let number = NEXT.fetch_add(1, Ordering::Relaxed);
    to.with_file_name(format!("{PART_PREFIX}{}-{number}", std::process::id()))
}

/// A path for Windows calls: full, NUL-terminated, and marked so it may pass 260 characters.
#[cfg(windows)]
pub(crate) fn wide(path: &Path) -> io::Result<Vec<u16>> {
    use std::os::windows::ffi::OsStrExt;
    let full = std::path::absolute(path)?;
    let text: Vec<u16> = full.as_os_str().encode_wide().collect();
    if text.contains(&0) {
        return Err(io::ErrorKind::InvalidInput.into());
    }
    let starts = |prefix: &str| text.iter().copied().take(prefix.len()).eq(prefix.encode_utf16());
    let (prefix, rest) = if starts(r"\\?\") || starts(r"\\.\") {
        ("", &text[..])
    } else if starts(r"\\") {
        (r"\\?\UNC\", &text[2..])
    } else {
        (r"\\?\", &text[..])
    };
    Ok(prefix.encode_utf16().chain(rest.iter().copied()).chain([0]).collect())
}
