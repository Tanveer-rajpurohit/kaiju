//! A rename that refuses to replace anything.
//!
//! `std::fs::rename` silently replaces an existing file. Checking first is not enough,
//! because another program can create the file between the check and the rename. Each system
//! has a call that does both in one step.

use std::io;
use std::path::Path;

/// Fails with `AlreadyExists` when `to` is taken and `CrossesDevices` when it is on another drive.
pub fn no_replace(from: &Path, to: &Path) -> io::Result<()> {
    platform(from, to)
}

#[cfg(windows)]
fn platform(from: &Path, to: &Path) -> io::Result<()> {
    use windows_sys::Win32::Storage::FileSystem::{MoveFileExW, MOVEFILE_WRITE_THROUGH};
    let (from, to) = (super::wide(from)?, super::wide(to)?);
    // Without MOVEFILE_REPLACE_EXISTING it refuses to replace, and without
    // MOVEFILE_COPY_ALLOWED it refuses to cross drives.
    // SAFETY: both are valid, NUL-terminated UTF-16 strings that outlive the call.
    if unsafe { MoveFileExW(from.as_ptr(), to.as_ptr(), MOVEFILE_WRITE_THROUGH) } == 0 {
        return Err(io::Error::last_os_error());
    }
    Ok(())
}

#[cfg(target_os = "macos")]
fn platform(from: &Path, to: &Path) -> io::Result<()> {
    use std::ffi::{c_char, c_int, c_uint};
    extern "C" {
        fn renamex_np(from: *const c_char, to: *const c_char, flags: c_uint) -> c_int;
    }
    const RENAME_EXCL: c_uint = 0x4;
    const ENOTSUP: i32 = 45;
    if only_case_differs(from, to) {
        return std::fs::rename(from, to);
    }
    let (from_c, to_c) = (c_path(from)?, c_path(to)?);
    // SAFETY: both are valid C strings that outlive the call.
    if unsafe { renamex_np(from_c.as_ptr(), to_c.as_ptr(), RENAME_EXCL) } == 0 {
        return Ok(());
    }
    let error = io::Error::last_os_error();
    if error.raw_os_error() == Some(ENOTSUP) {
        return by_link(from, to);
    }
    Err(error)
}

/// `Notes` to `notes` is the same file on a Mac, so "already exists" would be wrong.
#[cfg(target_os = "macos")]
fn only_case_differs(from: &Path, to: &Path) -> bool {
    use std::os::unix::fs::MetadataExt;
    let lower = |path: &Path| path.to_string_lossy().to_lowercase();
    if from == to || lower(from) != lower(to) {
        return false;
    }
    match (from.symlink_metadata(), to.symlink_metadata()) {
        (Ok(a), Ok(b)) => a.dev() == b.dev() && a.ino() == b.ino() && a.nlink() == b.nlink(),
        _ => false,
    }
}

#[cfg(target_os = "linux")]
fn platform(from: &Path, to: &Path) -> io::Result<()> {
    use std::ffi::{c_char, c_int, c_uint};
    extern "C" {
        fn renameat2(
            from_dir: c_int,
            from: *const c_char,
            to_dir: c_int,
            to: *const c_char,
            flags: c_uint,
        ) -> c_int;
    }
    const AT_FDCWD: c_int = -100;
    const RENAME_NOREPLACE: c_uint = 1;
    const EINVAL: i32 = 22;
    const ENOSYS: i32 = 38;
    let (from_c, to_c) = (c_path(from)?, c_path(to)?);
    // SAFETY: both are valid C strings that outlive the call.
    if unsafe { renameat2(AT_FDCWD, from_c.as_ptr(), AT_FDCWD, to_c.as_ptr(), RENAME_NOREPLACE) } == 0 {
        return Ok(());
    }
    let error = io::Error::last_os_error();
    // Some file systems, such as older network drives, do not offer the flag.
    if matches!(error.raw_os_error(), Some(EINVAL | ENOSYS)) && !to.starts_with(from) {
        return by_link(from, to);
    }
    Err(error)
}

#[cfg(unix)]
fn c_path(path: &Path) -> io::Result<std::ffi::CString> {
    use std::os::unix::ffi::OsStrExt;
    std::ffi::CString::new(path.as_os_str().as_bytes()).map_err(io::Error::other)
}

/// For file systems without a safe rename. Making a hard link also refuses to replace.
#[cfg(unix)]
fn by_link(from: &Path, to: &Path) -> io::Result<()> {
    if !from.symlink_metadata()?.is_dir() {
        std::fs::hard_link(from, to)?;
        return std::fs::remove_file(from);
    }
    // Folders cannot be hard linked. Claiming the name first is safe: a rename replaces only
    // an empty folder, so anything another program puts there makes it fail.
    std::fs::create_dir(to)?;
    std::fs::rename(from, to).inspect_err(|_| {
        let _ = std::fs::remove_dir(to);
    })
}
