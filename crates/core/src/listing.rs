//! Reading one folder. The whole folder stays here, and the window asks only for visible rows.

use crate::{natural, pathcode};
use serde::{Deserialize, Serialize};
use std::cmp::Ordering;
use std::ffi::{OsStr, OsString};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering::Relaxed};
use std::time::{SystemTime, UNIX_EPOCH};
use std::{fs, io};

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Kind {
    Folder,
    File,
    /// A symlink or Windows junction to a folder.
    FolderLink,
    FileLink,
    BrokenLink,
}

impl Kind {
    pub(crate) fn of_link(path: &Path) -> Self {
        match fs::metadata(path) {
            Ok(target) if target.is_dir() => Kind::FolderLink,
            Ok(_) => Kind::FileLink,
            Err(_) => Kind::BrokenLink,
        }
    }

    pub fn opens_as_folder(self) -> bool {
        matches!(self, Kind::Folder | Kind::FolderLink)
    }
}

#[derive(Clone, Debug)]
pub struct Entry {
    /// The name as shown. See `raw_name` for the rare name that is not valid text.
    pub name: String,
    raw_name: Option<OsString>,
    pub kind: Kind,
    /// Unknown for folders until something measures them.
    pub size: Option<u64>,
    pub modified: Option<SystemTime>,
    pub hidden: bool,
    name_key: Box<[u8]>,
}

impl Entry {
    pub(crate) fn describe(item: &fs::DirEntry) -> io::Result<Self> {
        // Describes the link itself. On Windows this costs no extra disk access.
        let meta = item.metadata()?;
        let kind = if is_link(&meta) {
            Kind::of_link(&item.path())
        } else if meta.is_dir() {
            Kind::Folder
        } else {
            Kind::File
        };
        let size = (kind == Kind::File).then_some(meta.len());
        Ok(Entry::new(item.file_name(), kind, size, meta.modified().ok(), has_hidden_flag(&meta)))
    }

    /// `hidden_flag` is what the system says. A leading dot hides an item everywhere.
    pub(crate) fn new(
        file_name: OsString,
        kind: Kind,
        size: Option<u64>,
        modified: Option<SystemTime>,
        hidden_flag: bool,
    ) -> Self {
        let (name, raw_name) = match file_name.into_string() {
            Ok(name) => (name, None),
            Err(raw) => (raw.to_string_lossy().into_owned(), Some(raw)),
        };
        let hidden = hidden_flag || name.starts_with('.');
        Entry { name_key: natural::key(&name), name, raw_name, kind, size, modified, hidden }
    }

    /// The real name on disk, even when it cannot be shown exactly.
    pub fn file_name(&self) -> &OsStr {
        self.raw_name.as_deref().unwrap_or(OsStr::new(&self.name))
    }

    /// `None` for folders, so sorting by kind groups them together.
    fn extension(&self) -> Option<String> {
        let extension =
            || Path::new(&self.name).extension().unwrap_or_default().to_string_lossy().to_lowercase();
        (!self.kind.opens_as_folder()).then(extension)
    }
}

/// One entry in the form the window receives.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Row {
    pub path: String,
    pub name: String,
    pub kind: Kind,
    pub size: Option<u64>,
    /// Milliseconds since 1970.
    pub modified: Option<i64>,
    pub hidden: bool,
}

impl Row {
    pub(crate) fn new(folder: &Path, entry: &Entry) -> Self {
        Row {
            path: pathcode::encode(&folder.join(entry.file_name())),
            name: entry.name.clone(),
            kind: entry.kind,
            size: entry.size,
            modified: entry.modified.map(millis),
            hidden: entry.hidden,
        }
    }
}

fn millis(time: SystemTime) -> i64 {
    match time.duration_since(UNIX_EPOCH) {
        Ok(after) => after.as_millis() as i64,
        Err(before) => -(before.duration().as_millis() as i64),
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum SortBy {
    Name,
    Modified,
    Size,
    Kind,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Order {
    pub by: SortBy,
    pub descending: bool,
    pub folders_first: bool,
}

impl Default for Order {
    fn default() -> Self {
        Order { by: SortBy::Name, descending: false, folders_first: false }
    }
}

#[derive(Debug)]
pub struct Listing {
    pub folder: PathBuf,
    entries: Vec<Entry>,
    /// Items the system would not describe. Shown as a count, never dropped silently.
    pub unreadable: usize,
}

impl Listing {
    /// Reads and sorts a folder. Returns `Interrupted` soon after `cancel` is set.
    pub fn read(folder: &Path, show_hidden: bool, order: Order, cancel: &AtomicBool) -> io::Result<Self> {
        let found = gather_all(folder, show_hidden, cancel)?;
        if cancel.load(Relaxed) {
            return Err(io::ErrorKind::Interrupted.into());
        }
        let mut listing =
            Listing { folder: folder.to_path_buf(), entries: found.entries, unreadable: found.unreadable };
        listing.sort(order);
        Ok(listing)
    }

    pub fn sort(&mut self, order: Order) {
        self.entries.sort_unstable_by(|a, b| compare(a, b, order));
    }

    pub fn path(&self, entry: &Entry) -> PathBuf {
        self.folder.join(entry.file_name())
    }

    pub fn entries(&self) -> &[Entry] {
        &self.entries
    }

    /// Rows from `start`, at most `count`. Out of range gives fewer rows, not an error,
    /// because the window can ask while a folder is shrinking.
    pub fn rows(&self, start: usize, count: usize) -> Vec<Row> {
        self.entries.iter().skip(start).take(count).map(|entry| Row::new(&self.folder, entry)).collect()
    }
}

/// The top of a folder in name order, long before every file in it has been described. `None`
/// for other orders, which need the details of every file first.
///
/// On macOS the names of 100,000 files take about 80 ms, but their details take over 200 ms
/// inside the system. So the window shows these rows while [`Listing::read`] runs.
pub fn first_rows(
    folder: &Path,
    show_hidden: bool,
    order: Order,
    count: usize,
) -> io::Result<Option<Vec<Row>>> {
    if order.by != SortBy::Name {
        return Ok(None);
    }
    if cfg!(windows) {
        // Windows gives the details along with the names, so reading everything is faster.
        let everything = Listing::read(folder, show_hidden, order, &AtomicBool::new(false))?;
        return Ok(Some(everything.rows(0, count)));
    }
    let mut names = Vec::new();
    for item in fs::read_dir(folder)?.flatten() {
        let name = item.file_name().to_string_lossy().into_owned();
        if show_hidden || !name.starts_with('.') {
            let in_first_group = order.folders_first && opens_as_folder(&item);
            names.push((!in_first_group, natural::key(&name), name, item));
        }
    }
    let by_name = |a: &(bool, Box<[u8]>, String, fs::DirEntry),
                   b: &(bool, Box<[u8]>, String, fs::DirEntry)| {
        let names = natural::compare((&a.1, &a.2), (&b.1, &b.2));
        a.0.cmp(&b.0).then(if order.descending { names.reverse() } else { names })
    };
    names.sort_unstable_by(by_name);
    let rows = names
        .iter()
        .filter_map(|(.., item)| Entry::describe(item).ok())
        // Some items are hidden by a flag that only their details show.
        .filter(|entry| show_hidden || !entry.hidden)
        .take(count)
        .map(|entry| Row::new(folder, &entry))
        .collect();
    Ok(Some(rows))
}

fn opens_as_folder(item: &fs::DirEntry) -> bool {
    item.file_type().is_ok_and(|kind| kind.is_dir() || (kind.is_symlink() && item.path().is_dir()))
}

#[derive(Default)]
struct Found {
    entries: Vec<Entry>,
    unreadable: usize,
}

impl Found {
    fn add(&mut self, entry: io::Result<Entry>, show_hidden: bool) {
        match entry {
            Ok(entry) if entry.hidden && !show_hidden => {}
            Ok(entry) => self.entries.push(entry),
            // Deleted between being listed and being read.
            Err(error) if error.kind() == io::ErrorKind::NotFound => {}
            Err(_) => self.unreadable += 1,
        }
    }
}

/// Windows hands over the details with each name. Collecting the 600-byte items first to
/// share between threads measured slower than describing them one by one.
#[cfg(windows)]
fn gather_all(folder: &Path, show_hidden: bool, cancel: &AtomicBool) -> io::Result<Found> {
    let mut found = Found::default();
    for item in fs::read_dir(folder)?.take_while(|_| !cancel.load(Relaxed)) {
        found.add(item.and_then(|item| Entry::describe(&item)), show_hidden);
    }
    Ok(found)
}

/// Other systems need one more call for each file, and that wait is most of the work, so
/// several threads share it.
#[cfg(unix)]
fn gather_all(folder: &Path, show_hidden: bool, cancel: &AtomicBool) -> io::Result<Found> {
    /// Below this, starting threads costs more than it saves.
    const SMALLEST_PART: usize = 2_000;
    let mut found = Found::default();
    let mut readable = Vec::new();
    for item in fs::read_dir(folder)?.take_while(|_| !cancel.load(Relaxed)) {
        match item {
            Ok(item) => readable.push(item),
            Err(_) => found.unreadable += 1,
        }
    }
    let gather = |part: &[fs::DirEntry]| {
        let mut found = Found::default();
        for item in part.iter().take_while(|_| !cancel.load(Relaxed)) {
            found.add(Entry::describe(item), show_hidden);
        }
        found
    };
    let threads = std::thread::available_parallelism().map_or(1, |n| n.get()).min(8);
    let size = readable.len().div_ceil(threads).max(SMALLEST_PART);
    std::thread::scope(|scope| {
        let running: Vec<_> = readable.chunks(size).map(|part| scope.spawn(|| gather(part))).collect();
        for part in running {
            let part = part.join().expect("a listing thread panicked");
            found.entries.extend(part.entries);
            found.unreadable += part.unreadable;
        }
    });
    Ok(found)
}

/// True for symlinks and Windows junctions, the things that must never be followed by accident.
pub fn is_link(meta: &fs::Metadata) -> bool {
    meta.file_type().is_symlink()
}

#[cfg(windows)]
fn has_hidden_flag(meta: &fs::Metadata) -> bool {
    use std::os::windows::fs::MetadataExt;
    const HIDDEN: u32 = 0x2;
    meta.file_attributes() & HIDDEN != 0
}

#[cfg(target_os = "macos")]
fn has_hidden_flag(meta: &fs::Metadata) -> bool {
    use std::os::macos::fs::MetadataExt;
    const UF_HIDDEN: u32 = 0x8000;
    meta.st_flags() & UF_HIDDEN != 0
}

#[cfg(all(unix, not(target_os = "macos")))]
fn has_hidden_flag(_meta: &fs::Metadata) -> bool {
    false
}

fn compare(a: &Entry, b: &Entry, order: Order) -> Ordering {
    if order.folders_first {
        let groups = b.kind.opens_as_folder().cmp(&a.kind.opens_as_folder());
        if groups != Ordering::Equal {
            return groups;
        }
    }
    let by_name = || natural::compare((&a.name_key, &a.name), (&b.name_key, &b.name));
    let result = match order.by {
        SortBy::Name => by_name(),
        SortBy::Modified => a.modified.cmp(&b.modified).then_with(by_name),
        SortBy::Size => a.size.cmp(&b.size).then_with(by_name),
        SortBy::Kind => a.extension().cmp(&b.extension()).then_with(by_name),
    };
    if order.descending {
        result.reverse()
    } else {
        result
    }
}
