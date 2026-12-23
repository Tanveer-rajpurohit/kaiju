//! Reading a folder on macOS with `getattrlistbulk`, which describes many files in one call.

use crate::listing::{Entry, Kind};
use std::ffi::{c_int, c_void, OsString};
use std::fs::File;
use std::io;
use std::os::fd::AsRawFd;
use std::os::unix::ffi::OsStringExt;
use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering::Relaxed};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

/// `struct attrlist` from `sys/attr.h`.
#[repr(C)]
struct Wanted {
    count: u16,
    reserved: u16,
    common: u32,
    volume: u32,
    folder: u32,
    file: u32,
    fork: u32,
}

extern "C" {
    fn getattrlistbulk(
        folder: c_int,
        wanted: *mut Wanted,
        buffer: *mut c_void,
        size: usize,
        options: u64,
    ) -> c_int;
}

const NAME: u32 = 0x0000_0001;
const TYPE: u32 = 0x0000_0008;
const MODIFIED: u32 = 0x0000_0400;
const FLAGS: u32 = 0x0004_0000;
const ERROR: u32 = 0x2000_0000;
const RETURNED: u32 = 0x8000_0000;
const FILE_LENGTH: u32 = 0x0000_0200;

const TYPE_FOLDER: u32 = 2;
const TYPE_LINK: u32 = 5;
const HIDDEN: u32 = 0x8000;
const ENOTSUP: i32 = 45;

/// Calls `on_entry` for each item in no particular order. Stops early when cancelled.
pub fn each(
    folder: &Path,
    cancel: &AtomicBool,
    mut on_entry: impl FnMut(io::Result<Entry>),
) -> io::Result<()> {
    let open = File::open(folder)?;
    let mut wanted = Wanted {
        count: 5,
        reserved: 0,
        common: RETURNED | ERROR | NAME | TYPE | MODIFIED | FLAGS,
        volume: 0,
        folder: 0,
        file: FILE_LENGTH,
        fork: 0,
    };
    let mut buffer = vec![0u8; 256 * 1024];
    while !cancel.load(Relaxed) {
        // SAFETY: the folder is open, and both pointers are valid for the sizes given.
        let count = unsafe {
            getattrlistbulk(open.as_raw_fd(), &mut wanted, buffer.as_mut_ptr().cast(), buffer.len(), 0)
        };
        if count < 0 {
            let error = io::Error::last_os_error();
            return Err(if error.raw_os_error() == Some(ENOTSUP) {
                io::ErrorKind::Unsupported.into()
            } else {
                error
            });
        }
        if count == 0 {
            break;
        }
        let mut rest = &buffer[..];
        for _ in 0..count {
            let length = Fields(rest).u32().ok_or_else(damaged)? as usize;
            let record = rest.get(..length).filter(|record| record.len() > 4).ok_or_else(damaged)?;
            on_entry(entry(folder, record).ok_or_else(damaged)?);
            rest = &rest[length..];
        }
    }
    Ok(())
}

fn damaged() -> io::Error {
    io::Error::new(io::ErrorKind::InvalidData, "The system described this folder in an unknown way.")
}

/// One record: its length, which details follow, then the details packed in a fixed order.
/// `None` when the record does not have the documented shape.
fn entry(folder: &Path, record: &[u8]) -> Option<io::Result<Entry>> {
    let mut fields = Fields(record.get(4..)?);
    let common = fields.u32()?;
    let (_volume, _folder) = (fields.u32()?, fields.u32()?);
    let file = fields.u32()?;
    let _fork = fields.u32()?;

    if common & ERROR != 0 {
        let code = fields.u32()?;
        if code != 0 {
            return Some(Err(io::Error::from_raw_os_error(code as i32)));
        }
    }
    if common & NAME == 0 {
        return None;
    }
    // The name is stored later in the record, at an offset counted from this field.
    let name_field = record.len() - fields.0.len();
    let (offset, length) = (fields.u32()? as usize, fields.u32()? as usize);
    let start = name_field.checked_add(offset)?;
    let name = record.get(start..start.checked_add(length)?)?;
    let name = OsString::from_vec(name.strip_suffix(b"\0").unwrap_or(name).to_vec());

    let kind = if common & TYPE != 0 { fields.u32()? } else { 0 };
    let modified = if common & MODIFIED != 0 { Some((fields.u64()? as i64, fields.u64()?)) } else { None };
    let flags = if common & FLAGS != 0 { fields.u32()? } else { 0 };
    let length = if file & FILE_LENGTH != 0 { Some(fields.u64()?) } else { None };

    let kind = match kind {
        TYPE_FOLDER => Kind::Folder,
        TYPE_LINK => Kind::of_link(&folder.join(&name)),
        _ => Kind::File,
    };
    let size = length.filter(|_| kind == Kind::File);
    Some(Ok(Entry::new(name, kind, size, modified.and_then(|(s, n)| time(s, n)), flags & HIDDEN != 0)))
}

fn time(seconds: i64, nanos: u64) -> Option<SystemTime> {
    let whole = Duration::from_secs(seconds.unsigned_abs());
    let base = if seconds < 0 { UNIX_EPOCH.checked_sub(whole) } else { UNIX_EPOCH.checked_add(whole) };
    base?.checked_add(Duration::from_nanos(nanos))
}

/// Takes numbers off the front. The fields are packed, so they cannot be read in place.
struct Fields<'a>(&'a [u8]);

impl Fields<'_> {
    fn u32(&mut self) -> Option<u32> {
        let (first, rest) = self.0.split_first_chunk()?;
        self.0 = rest;
        Some(u32::from_ne_bytes(*first))
    }

    fn u64(&mut self) -> Option<u64> {
        let (first, rest) = self.0.split_first_chunk()?;
        self.0 = rest;
        Some(u64::from_ne_bytes(*first))
    }
}

#[cfg(test)]
mod probe {
    #[test]
    #[ignore = "temporary measurement"]
    fn huge_phases() {
        use super::*;
        use std::time::Instant;
        let dir = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../target/tmp/huge");
        println!("processors {:?}", std::thread::available_parallelism());
        for _ in 0..4 {
            let start = Instant::now();
            let mut entries = Vec::new();
            each(&dir, &AtomicBool::new(false), |entry| entries.push(entry.unwrap())).unwrap();
            let all = start.elapsed();
            let start = Instant::now();
            let open = File::open(&dir).unwrap();
            let mut buffer = vec![0u8; 256 * 1024];
            let mut calls = 0;
            for common in [RETURNED | ERROR | NAME | TYPE | MODIFIED | FLAGS] {
                let mut wanted = Wanted {
                    count: 5,
                    reserved: 0,
                    common,
                    volume: 0,
                    folder: 0,
                    file: FILE_LENGTH,
                    fork: 0,
                };
                while unsafe {
                    getattrlistbulk(
                        open.as_raw_fd(),
                        &mut wanted,
                        buffer.as_mut_ptr().cast(),
                        buffer.len(),
                        0,
                    )
                } > 0
                {
                    calls += 1;
                }
            }
            let raw = start.elapsed();
            let start = Instant::now();
            entries.sort_unstable_by(|a, b| a.name.cmp(&b.name));
            println!(
                "bulk with entries {all:?}, bulk calls alone {raw:?} in {calls} calls, plain sort {:?}",
                start.elapsed()
            );
        }
    }
}
