//! Clearing what is safe to clear. Checks everything again here, whatever the window asked.

use crate::bin::Bin;
use crate::importance::{label, Importance, Places};
use crate::listing::is_link;
use crate::ops::{self, Done, Problem};
use std::fs;
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime};

/// An installer or an open app may still be using newer temporary files.
const RECENT: Duration = Duration::from_secs(24 * 60 * 60);

#[derive(Debug, Default)]
pub struct Cleared {
    /// Can be undone one by one, like any delete.
    pub done: Vec<Done>,
    /// In use, too new, or refused by the system. Left where they are.
    pub kept: Vec<PathBuf>,
}

/// Moves the contents of a cache folder to the bin and keeps the folder itself, because some
/// apps fail when their cache folder is missing. The space comes back once the bin is emptied.
pub fn clear(folder: &Path, places: &Places, bin: &dyn Bin, now: SystemTime) -> Result<Cleared, Problem> {
    let io = |error| Problem::Io { path: folder.to_path_buf(), error };
    // A link inside a cache folder could lead anywhere, so judge the place it really is.
    let real = without_prefix(folder.canonicalize().map_err(io)?);
    let safe = |path: &Path| label(path, places).importance == Importance::SafeToClear;
    if !safe(folder) || !safe(&real) || !real.is_dir() {
        return Err(Problem::Refused("This is not on the list of things that are safe to clear."));
    }
    let mut cleared = Cleared::default();
    for item in fs::read_dir(&real).map_err(io)? {
        let path = item.map_err(io)?.path();
        if is_recent(&path, now) {
            cleared.kept.push(path);
            continue;
        }
        match ops::delete(&path, bin) {
            Ok(done) => cleared.done.push(done),
            Err(_) => cleared.kept.push(path),
        }
    }
    Ok(cleared)
}

/// Looks one level inside folders too, since a folder's own date misses edits to its files.
fn is_recent(path: &Path, now: SystemTime) -> bool {
    let recent = |path: &Path| {
        path.symlink_metadata()
            .and_then(|meta| meta.modified())
            // A date in the future, or none at all, counts as recent.
            .map_or(true, |modified| now.duration_since(modified).map_or(true, |age| age < RECENT))
    };
    let real_folder = path.symlink_metadata().is_ok_and(|meta| meta.is_dir() && !is_link(&meta));
    recent(path)
        || (real_folder
            && fs::read_dir(path).map_or(true, |items| items.flatten().any(|item| recent(&item.path()))))
}

/// `canonicalize` adds `\\?\` on Windows, which would match none of the known places.
pub fn without_prefix(path: PathBuf) -> PathBuf {
    match path.to_str().and_then(|text| text.strip_prefix(r"\\?\")) {
        Some(rest) if !rest.starts_with("UNC") => PathBuf::from(rest),
        _ => path,
    }
}
