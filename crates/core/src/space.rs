//! Measuring what takes space on a drive, hidden items included.

use crate::listing::is_link;
use std::collections::HashSet;
use std::fs::{self, Metadata};
use std::io;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, AtomicUsize, Ordering::Relaxed};
use std::sync::Mutex;

/// Items smaller than this are added to their folder's total but not listed one by one.
/// It keeps a drive with a million files small in memory.
pub const LISTED_FROM: u64 = 1024 * 1024;

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Node {
    pub path: PathBuf,
    /// Space used on the drive, which can differ from the length of the files.
    pub size: u64,
    pub files: u64,
    pub is_folder: bool,
    /// Largest first. Only items of at least [`LISTED_FROM`].
    pub children: Vec<Node>,
}

#[derive(Debug)]
pub struct Scan {
    pub root: Node,
    /// Places the system would not let us read. Their size is unknown and must be shown as such.
    pub unreadable: Vec<PathBuf>,
}

/// Live numbers for the window, and the way to stop.
#[derive(Default)]
pub struct Progress {
    pub files: AtomicU64,
    pub bytes: AtomicU64,
    pub cancel: AtomicBool,
}

pub fn scan(root: &Path, progress: &Progress) -> io::Result<Scan> {
    let meta = fs::metadata(root)?;
    fs::read_dir(root)?;
    let work = Work {
        progress,
        drive: drive_of(&meta),
        counted: Mutex::default(),
        unreadable: Mutex::default(),
        spare_threads: AtomicUsize::new(std::thread::available_parallelism().map_or(1, |n| n.get()).min(8)),
    };
    let node = std::thread::scope(|scope| {
        big_stack().spawn_scoped(scope, || work.folder(root.to_path_buf()))?.join().map_err(|_| crashed())
    })?;
    if progress.cancel.load(Relaxed) {
        return Err(io::ErrorKind::Interrupted.into());
    }
    let mut unreadable = work.unreadable.into_inner().map_err(|_| crashed())?;
    unreadable.sort();
    Ok(Scan { root: node, unreadable })
}

/// Folders can be nested thousands deep, which would overflow a normal thread.
fn big_stack() -> std::thread::Builder {
    std::thread::Builder::new().stack_size(32 * 1024 * 1024)
}

fn crashed() -> io::Error {
    io::Error::other("The scan stopped unexpectedly.")
}

struct Work<'a> {
    progress: &'a Progress,
    drive: u64,
    /// Files with several names are counted once.
    counted: Mutex<HashSet<(u64, u64)>>,
    unreadable: Mutex<Vec<PathBuf>>,
    spare_threads: AtomicUsize,
}

impl Work<'_> {
    fn folder(&self, path: PathBuf) -> Node {
        let mut node = Node { path, size: 0, files: 0, is_folder: true, children: Vec::new() };
        let Ok(items) = fs::read_dir(&node.path) else {
            self.unreadable(&node.path);
            return node;
        };
        let mut folders = Vec::new();
        for item in items {
            if self.progress.cancel.load(Relaxed) {
                return node;
            }
            let Ok(item) = item else {
                self.unreadable(&node.path);
                break;
            };
            let Ok(meta) = item.metadata() else {
                self.unreadable(&item.path());
                continue;
            };
            // A link takes no real space, and following it would count things twice.
            if is_link(&meta) {
                continue;
            }
            if meta.is_dir() {
                // Another drive, or a made-up one such as /proc, that only appears here.
                if drive_of(&meta) == self.drive {
                    folders.push(item.path());
                }
                continue;
            }
            let size = if self.first_time(&meta) { size_on_drive(&item, &meta) } else { 0 };
            self.progress.files.fetch_add(1, Relaxed);
            self.progress.bytes.fetch_add(size, Relaxed);
            node.size += size;
            node.files += 1;
            if size >= LISTED_FROM {
                node.children.push(Node {
                    path: item.path(),
                    size,
                    files: 1,
                    is_folder: false,
                    children: vec![],
                });
            }
        }
        std::thread::scope(|scope| {
            let mut running = Vec::new();
            for folder in folders {
                if self.take_thread() {
                    let path = folder.clone();
                    let started = big_stack().spawn_scoped(scope, || {
                        let node = self.folder(folder);
                        self.spare_threads.fetch_add(1, Relaxed);
                        node
                    });
                    match started {
                        Ok(thread) => running.push((path, thread)),
                        Err(_) => node.add(self.folder(path)),
                    }
                } else {
                    node.add(self.folder(folder));
                }
            }
            for (path, thread) in running {
                match thread.join() {
                    Ok(child) => node.add(child),
                    Err(_) => self.unreadable(&path),
                }
            }
        });
        node.children.sort_unstable_by(|a, b| b.size.cmp(&a.size).then_with(|| a.path.cmp(&b.path)));
        node
    }

    fn take_thread(&self) -> bool {
        self.spare_threads.try_update(Relaxed, Relaxed, |spare| spare.checked_sub(1)).is_ok()
    }

    fn unreadable(&self, path: &Path) {
        if let Ok(mut list) = self.unreadable.lock() {
            list.push(path.to_path_buf());
        }
    }

    #[cfg(unix)]
    fn first_time(&self, meta: &Metadata) -> bool {
        use std::os::unix::fs::MetadataExt;
        meta.nlink() < 2 || self.counted.lock().map_or(true, |mut seen| seen.insert((meta.dev(), meta.ino())))
    }

    /// Windows tells the number of names only after opening each file, which would make a
    /// scan many times slower. So a file with two names is counted twice there.
    #[cfg(windows)]
    fn first_time(&self, _meta: &Metadata) -> bool {
        let _ = &self.counted;
        true
    }
}

impl Node {
    fn add(&mut self, child: Node) {
        self.size += child.size;
        self.files += child.files;
        if child.size >= LISTED_FROM {
            self.children.push(child);
        }
    }

    pub fn find(&self, path: &Path) -> Option<&Node> {
        if self.path == path {
            return Some(self);
        }
        self.children.iter().find(|child| path.starts_with(&child.path))?.find(path)
    }
}

#[cfg(unix)]
fn drive_of(meta: &Metadata) -> u64 {
    std::os::unix::fs::MetadataExt::dev(meta)
}

/// On Windows other drives appear only through links, and those are skipped already.
#[cfg(windows)]
fn drive_of(_meta: &Metadata) -> u64 {
    0
}

#[cfg(unix)]
fn size_on_drive(_item: &fs::DirEntry, meta: &Metadata) -> u64 {
    std::os::unix::fs::MetadataExt::blocks(meta) * 512
}

#[cfg(windows)]
fn size_on_drive(item: &fs::DirEntry, meta: &Metadata) -> u64 {
    use std::os::windows::fs::MetadataExt;
    use windows_sys::Win32::Storage::FileSystem::{
        GetCompressedFileSizeW, FILE_ATTRIBUTE_COMPRESSED, FILE_ATTRIBUTE_OFFLINE,
        FILE_ATTRIBUTE_RECALL_ON_DATA_ACCESS, FILE_ATTRIBUTE_SPARSE_FILE, INVALID_FILE_SIZE,
    };
    /// The usual NTFS block. Files take whole blocks.
    const BLOCK: u64 = 4096;
    // Cloud files that are not downloaded, and compressed ones, take less than their length.
    const SMALLER: u32 = FILE_ATTRIBUTE_COMPRESSED
        | FILE_ATTRIBUTE_SPARSE_FILE
        | FILE_ATTRIBUTE_OFFLINE
        | FILE_ATTRIBUTE_RECALL_ON_DATA_ACCESS;
    if meta.file_attributes() & SMALLER != 0 {
        if let Ok(path) = crate::ops::wide(&item.path()) {
            let mut high = 0;
            // SAFETY: the string is NUL-terminated and `high` outlives the call.
            let low = unsafe { GetCompressedFileSizeW(path.as_ptr(), &mut high) };
            let failed = low == INVALID_FILE_SIZE && io::Error::last_os_error().raw_os_error() != Some(0);
            if !failed {
                return u64::from(high) << 32 | u64::from(low);
            }
        }
    }
    meta.len().next_multiple_of(BLOCK)
}
