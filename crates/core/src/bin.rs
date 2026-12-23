//! The Recycle Bin on Windows, the Trash on macOS and Linux.
//!
//! The only file that uses the `trash` package. The package is finished and no longer
//! maintained, so keeping it here makes it easy to replace.

use std::io;
use std::path::Path;

pub trait Bin: Sync {
    /// Moves an item to the bin. Must fail, and leave the item alone, rather than delete it for good.
    fn put(&self, path: &Path) -> io::Result<Ticket>;
    fn restore(&self, ticket: &Ticket) -> io::Result<()>;
}

/// Finds an item in the bin again.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Ticket(Option<std::ffi::OsString>);

impl Ticket {
    pub fn new(id: impl Into<std::ffi::OsString>) -> Self {
        Ticket(Some(id.into()))
    }

    pub fn id(&self) -> Option<&std::ffi::OsStr> {
        self.0.as_deref()
    }
}

pub struct SystemBin;

#[cfg(not(target_os = "macos"))]
impl Bin for SystemBin {
    fn put(&self, path: &Path) -> io::Result<Ticket> {
        use trash::os_limited::list;
        // The bin does not say which entry it made, so compare before and after.
        let path = real_place(path)?;
        let here = |item: &trash::TrashItem| item.original_path() == path;
        let before: Vec<_> = list().unwrap_or_default().into_iter().filter(here).collect();
        trash::delete(&path).map_err(plain)?;
        let new = list().unwrap_or_default().into_iter().filter(here).find(|item| !before.contains(item));
        Ok(Ticket(new.map(|item| item.id)))
    }

    fn restore(&self, ticket: &Ticket) -> io::Result<()> {
        use trash::os_limited::{list, restore_all};
        let gone = || io::Error::new(io::ErrorKind::NotFound, "The item is no longer in the bin.");
        let id = ticket.id().ok_or_else(gone)?;
        let item = list().map_err(plain)?.into_iter().find(|item| item.id == id).ok_or_else(gone)?;
        restore_all([item]).map_err(plain)
    }
}

/// The bin records the path with its parent folder resolved, but the last part as it is.
#[cfg(not(target_os = "macos"))]
fn real_place(path: &Path) -> io::Result<std::path::PathBuf> {
    let name = path.file_name().ok_or(io::ErrorKind::InvalidInput)?;
    let parent = path.parent().ok_or(io::ErrorKind::InvalidInput)?.canonicalize()?;
    let text = parent.to_string_lossy();
    // Windows adds `\\?\` here, but the bin lists items without it.
    let parent = match text.strip_prefix(r"\\?\UNC\") {
        Some(share) => format!(r"\\{share}").into(),
        None => text.strip_prefix(r"\\?\").map_or(parent.clone(), Into::into),
    };
    Ok(parent.join(name))
}

#[cfg(target_os = "macos")]
impl Bin for SystemBin {
    fn put(&self, path: &Path) -> io::Result<Ticket> {
        use trash::macos::{DeleteMethod, TrashContextExtMacos};
        let mut context = trash::TrashContext::default();
        // Asking Finder would show a permission prompt and play a sound for every delete.
        context.set_delete_method(DeleteMethod::NsFileManager);
        context.delete(path).map_err(plain)?;
        Ok(Ticket(None))
    }

    fn restore(&self, _ticket: &Ticket) -> io::Result<()> {
        Err(io::Error::new(
            io::ErrorKind::Unsupported,
            "Open the Trash and choose Put Back to restore this item.",
        ))
    }
}

fn plain(error: trash::Error) -> io::Error {
    match error {
        trash::Error::RestoreCollision { .. } => {
            io::Error::new(io::ErrorKind::AlreadyExists, "Something with the same name is there now.")
        }
        other => io::Error::other(other.to_string()),
    }
}
