//! Copying one file or folder to a name nobody uses yet.

use super::{link, Step, Watch};
use crate::listing::is_link;
use std::fs::{self, File, Metadata, OpenOptions};
use std::io::{self, Read};
use std::path::{Path, PathBuf};
use std::time::SystemTime;

const CHUNK: usize = 1024 * 1024;

/// What was copied, so a move can remove exactly that and nothing added since.
#[derive(Default)]
pub struct Copied {
    files: Vec<(PathBuf, Stamp)>,
    links: Vec<PathBuf>,
    /// Parents before children.
    folders: Vec<PathBuf>,
    /// The item being copied now, so an error can name it and not only the folder around it.
    pub now: PathBuf,
}

/// Changes when a file is written to.
#[derive(Clone, Copy, PartialEq, Eq)]
struct Stamp {
    size: u64,
    modified: Option<SystemTime>,
}

impl Stamp {
    fn of(path: &Path) -> io::Result<Self> {
        let meta = path.symlink_metadata()?;
        Ok(Stamp { size: meta.len(), modified: meta.modified().ok() })
    }
}

/// Copies `from` to `to`, which must not exist. Links are copied as links, never followed.
/// With `verify`, every file is read back and compared.
pub fn tree(from: &Path, to: &Path, verify: bool, watch: &dyn Watch, done: &mut Copied) -> io::Result<()> {
    done.now = from.to_path_buf();
    let meta = from.symlink_metadata()?;
    if is_link(&meta) {
        link::copy(from, to)?;
        done.links.push(from.to_path_buf());
        return Ok(());
    }
    if meta.is_dir() {
        fs::create_dir(to)?;
        done.folders.push(from.to_path_buf());
        for item in fs::read_dir(from)? {
            let item = item?;
            tree(&item.path(), &to.join(item.file_name()), verify, watch, done)?;
        }
        return finish_folder(&meta, to);
    }
    if !meta.is_file() {
        return Err(io::Error::new(io::ErrorKind::Unsupported, "This is a device or socket, not a file."));
    }
    let before = Stamp::of(from)?;
    file(from, to, &meta, watch)?;
    watch.step(Step::Flush, to)?;
    flush(to)?;
    if verify {
        same_bytes(from, to, watch)?;
    }
    if Stamp::of(from)? != before {
        return Err(io::Error::new(
            io::ErrorKind::ResourceBusy,
            "The file changed while it was being copied.",
        ));
    }
    done.files.push((from.to_path_buf(), before));
    Ok(())
}

/// Removes what was copied. A file that changed since stays, and so does any folder that
/// is not empty, so nothing that was not copied can be lost.
pub fn remove_originals(copied: &Copied, watch: &dyn Watch) -> io::Result<()> {
    let mut kept = 0;
    for (path, stamp) in &copied.files {
        watch.step(Step::RemoveOriginal, path)?;
        if Stamp::of(path)? == *stamp {
            fs::remove_file(path)?;
        } else {
            kept += 1;
        }
    }
    for path in &copied.links {
        watch.step(Step::RemoveOriginal, path)?;
        link::remove(path)?;
    }
    for folder in copied.folders.iter().rev() {
        if fs::remove_dir(folder).is_err() {
            kept += 1;
        }
    }
    if kept > 0 {
        return Err(io::Error::new(
            io::ErrorKind::DirectoryNotEmpty,
            "Everything was copied, but some items changed during the move, so the originals were kept.",
        ));
    }
    Ok(())
}

/// Removes a half-made copy. Never follows links.
pub fn discard(path: &Path) {
    let Ok(meta) = path.symlink_metadata() else { return };
    let _ = if is_link(&meta) {
        link::remove(path)
    } else if meta.is_dir() {
        fs::remove_dir_all(path)
    } else {
        fs::remove_file(path)
    };
}

fn same_bytes(a: &Path, b: &Path, watch: &dyn Watch) -> io::Result<()> {
    let (mut left, mut right) = (File::open(a)?, File::open(b)?);
    let (mut x, mut y) = (vec![0; CHUNK], vec![0; CHUNK]);
    loop {
        watch.step(Step::Compare, b)?;
        let (n, m) = (fill(&mut left, &mut x)?, fill(&mut right, &mut y)?);
        if x[..n] != y[..m] {
            return Err(io::Error::new(io::ErrorKind::InvalidData, "The copy does not match the original."));
        }
        if n == 0 {
            return Ok(());
        }
    }
}

fn fill(file: &mut File, buffer: &mut [u8]) -> io::Result<usize> {
    let mut filled = 0;
    while filled < buffer.len() {
        match file.read(&mut buffer[filled..]) {
            Ok(0) => break,
            Ok(n) => filled += n,
            Err(error) if error.kind() == io::ErrorKind::Interrupted => {}
            Err(error) => return Err(error),
        }
    }
    Ok(filled)
}

#[cfg(unix)]
fn file(from: &Path, to: &Path, meta: &Metadata, watch: &dyn Watch) -> io::Result<()> {
    use std::io::Write;
    use std::os::unix::fs::OpenOptionsExt;
    let mut source = File::open(from)?;
    // Private until the real permissions are set at the end.
    let mut target = OpenOptions::new().write(true).create_new(true).mode(0o600).open(to)?;
    let mut buffer = vec![0; CHUNK];
    loop {
        let n = fill(&mut source, &mut buffer)?;
        watch.step(Step::Write(n as u64), to)?;
        if n == 0 {
            break;
        }
        target.write_all(&buffer[..n])?;
    }
    #[cfg(target_os = "macos")]
    copy_mac_details(&source, &target)?;
    target.set_permissions(meta.permissions())?;
    if let Ok(modified) = meta.modified() {
        target.set_modified(modified)?;
    }
    Ok(())
}

/// Finder tags, comments and access lists.
#[cfg(target_os = "macos")]
fn copy_mac_details(from: &File, to: &File) -> io::Result<()> {
    use std::ffi::{c_int, c_void};
    use std::os::fd::AsRawFd;
    extern "C" {
        fn fcopyfile(from: c_int, to: c_int, state: *mut c_void, flags: u32) -> c_int;
    }
    const COPYFILE_ACL: u32 = 1;
    const COPYFILE_XATTR: u32 = 4;
    // SAFETY: both files are open, and a null state is documented as allowed.
    let result = unsafe {
        fcopyfile(from.as_raw_fd(), to.as_raw_fd(), std::ptr::null_mut(), COPYFILE_ACL | COPYFILE_XATTR)
    };
    if result < 0 {
        return Err(io::Error::last_os_error());
    }
    Ok(())
}

/// Windows copies the file itself, which keeps alternate streams and attributes.
#[cfg(windows)]
fn file(from: &Path, to: &Path, _meta: &Metadata, watch: &dyn Watch) -> io::Result<()> {
    use std::ffi::c_void;
    use windows_sys::Win32::Foundation::HANDLE;
    use windows_sys::Win32::Storage::FileSystem::{CopyFileExW, COPY_FILE_FAIL_IF_EXISTS};

    struct Context<'a> {
        watch: &'a dyn Watch,
        to: &'a Path,
        copied: i64,
        stopped: Option<io::Error>,
    }

    #[allow(clippy::too_many_arguments)]
    unsafe extern "system" fn progress(
        _total: i64,
        copied: i64,
        _stream_size: i64,
        _stream_copied: i64,
        _stream: u32,
        _reason: u32,
        _source: HANDLE,
        _target: HANDLE,
        data: *const c_void,
    ) -> u32 {
        const CONTINUE: u32 = 0;
        const CANCEL: u32 = 1;
        // SAFETY: `data` is the Context below, which outlives the copy and has no other user.
        let context = unsafe { &mut *(data as *mut Context) };
        let new = (copied - context.copied).max(0) as u64;
        context.copied = copied;
        match context.watch.step(Step::Write(new), context.to) {
            Ok(()) => CONTINUE,
            Err(error) => {
                context.stopped = Some(error);
                CANCEL
            }
        }
    }

    let (source, target) = (super::wide(from)?, super::wide(to)?);
    let mut context = Context { watch, to, copied: 0, stopped: None };
    // SAFETY: the strings are NUL-terminated and the context lives until the call returns.
    let ok = unsafe {
        CopyFileExW(
            source.as_ptr(),
            target.as_ptr(),
            Some(progress),
            (&raw mut context).cast(),
            std::ptr::null_mut(),
            COPY_FILE_FAIL_IF_EXISTS,
        )
    };
    if ok == 0 {
        let error = io::Error::last_os_error();
        return Err(context.stopped.unwrap_or(error));
    }
    Ok(())
}

/// Waits until the drive has the data, so removing the original afterwards is safe.
#[cfg(unix)]
fn flush(path: &Path) -> io::Result<()> {
    File::open(path)?.sync_all()
}

#[cfg(windows)]
fn flush(path: &Path) -> io::Result<()> {
    let permissions = path.metadata()?.permissions();
    if !permissions.readonly() {
        return OpenOptions::new().write(true).open(path)?.sync_all();
    }
    // Windows flushes only files opened for writing, which a read-only file refuses.
    let mut writable = permissions.clone();
    #[allow(clippy::permissions_set_readonly_false)]
    writable.set_readonly(false);
    fs::set_permissions(path, writable)?;
    let flushed = OpenOptions::new().write(true).open(path).and_then(|file| file.sync_all());
    fs::set_permissions(path, permissions)?;
    flushed
}

/// Dates and permissions go on last, because adding files changes the date.
fn finish_folder(meta: &Metadata, to: &Path) -> io::Result<()> {
    if let (Ok(modified), Ok(folder)) = (meta.modified(), open_folder(to)) {
        // Some drives cannot store folder dates. That is not worth failing a copy for.
        let _ = folder.set_modified(modified);
    }
    #[cfg(unix)]
    fs::set_permissions(to, meta.permissions())?;
    Ok(())
}

#[cfg(unix)]
fn open_folder(path: &Path) -> io::Result<File> {
    File::open(path)
}

#[cfg(windows)]
fn open_folder(path: &Path) -> io::Result<File> {
    use std::os::windows::fs::OpenOptionsExt;
    use windows_sys::Win32::Storage::FileSystem::{FILE_FLAG_BACKUP_SEMANTICS, FILE_WRITE_ATTRIBUTES};
    OpenOptions::new().access_mode(FILE_WRITE_ATTRIBUTES).custom_flags(FILE_FLAG_BACKUP_SEMANTICS).open(path)
}
