//! Copying and removing links themselves, never what they point to.

use std::path::Path;
use std::{fs, io};

#[cfg(unix)]
pub fn copy(from: &Path, to: &Path) -> io::Result<()> {
    std::os::unix::fs::symlink(fs::read_link(from)?, to)
}

#[cfg(unix)]
pub fn remove(path: &Path) -> io::Result<()> {
    fs::remove_file(path)
}

#[cfg(windows)]
pub fn copy(from: &Path, to: &Path) -> io::Result<()> {
    use std::os::windows::fs::{symlink_dir, symlink_file, FileTypeExt};
    let target = fs::read_link(from)?;
    if !from.symlink_metadata()?.file_type().is_symlink_dir() {
        return symlink_file(target, to);
    }
    // Making a symlink needs developer mode or administrator rights. A junction does not, but
    // it holds only full paths. pnpm fills node_modules with junctions, so this is common.
    match symlink_dir(&target, to) {
        Err(_) if target.is_absolute() => junction(&target, to),
        result => result,
    }
}

#[cfg(windows)]
pub fn remove(path: &Path) -> io::Result<()> {
    use std::os::windows::fs::FileTypeExt;
    if path.symlink_metadata()?.file_type().is_symlink_dir() {
        fs::remove_dir(path)
    } else {
        fs::remove_file(path)
    }
}

/// Makes a folder at `at` that leads to `target`.
#[cfg(windows)]
pub fn junction(target: &Path, at: &Path) -> io::Result<()> {
    use std::os::windows::fs::OpenOptionsExt;
    use std::os::windows::io::AsRawHandle;
    use windows_sys::Win32::Storage::FileSystem::{FILE_FLAG_BACKUP_SEMANTICS, FILE_FLAG_OPEN_REPARSE_POINT};
    use windows_sys::Win32::System::Ioctl::FSCTL_SET_REPARSE_POINT;
    use windows_sys::Win32::System::IO::DeviceIoControl;
    const IO_REPARSE_TAG_MOUNT_POINT: u32 = 0xA000_0003;

    let shown = target.to_string_lossy();
    let shown = shown.strip_prefix(r"\\?\").unwrap_or(&shown);
    let real: Vec<u16> = format!(r"\??\{shown}").encode_utf16().collect();
    let shown: Vec<u16> = shown.encode_utf16().collect();
    let bytes = |text: &[u16]| (text.len() * 2) as u16;

    // REPARSE_DATA_BUFFER for a mount point: four offsets, then both names, each ending in NUL.
    let mut data = Vec::new();
    data.extend(IO_REPARSE_TAG_MOUNT_POINT.to_le_bytes());
    data.extend((8 + bytes(&real) + 2 + bytes(&shown) + 2).to_le_bytes());
    data.extend(0u16.to_le_bytes());
    for field in [0, bytes(&real), bytes(&real) + 2, bytes(&shown)] {
        data.extend(field.to_le_bytes());
    }
    for unit in real.iter().chain(&[0]).chain(&shown).chain(&[0]) {
        data.extend(unit.to_le_bytes());
    }

    fs::create_dir(at)?;
    let folder = fs::OpenOptions::new()
        .write(true)
        .custom_flags(FILE_FLAG_BACKUP_SEMANTICS | FILE_FLAG_OPEN_REPARSE_POINT)
        .open(at)?;
    let mut returned = 0;
    // SAFETY: the handle is open, and `data` and `returned` outlive the call.
    let ok = unsafe {
        DeviceIoControl(
            folder.as_raw_handle(),
            FSCTL_SET_REPARSE_POINT,
            data.as_ptr().cast(),
            data.len() as u32,
            std::ptr::null_mut(),
            0,
            &mut returned,
            std::ptr::null_mut(),
        )
    };
    if ok == 0 {
        let error = io::Error::last_os_error();
        drop(folder);
        let _ = fs::remove_dir(at);
        return Err(error);
    }
    Ok(())
}
