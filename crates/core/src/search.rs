//! Finding files by name below a folder.

use crate::listing::{Entry, Kind, Row};
use std::collections::VecDeque;
use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering::Relaxed};
use std::time::{Duration, Instant};
use std::{fs, io};

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Summary {
    pub found: usize,
    /// Folders that could not be opened, so the window can say the result may be incomplete.
    pub unreadable: usize,
    /// True when the search ended at `limit`.
    pub limited: bool,
    pub cancelled: bool,
}

/// Calls `on_batch` with matches as they are found, nearest folders first. Every word must be
/// in the name, in any order, and case is ignored. Links are listed but never entered, so a
/// link that points back up cannot trap the search.
pub fn by_name(
    root: &Path,
    words: &str,
    show_hidden: bool,
    limit: usize,
    cancel: &AtomicBool,
    mut on_batch: impl FnMut(Vec<Row>),
) -> io::Result<Summary> {
    let words: Vec<String> = words.split_whitespace().map(str::to_lowercase).collect();
    let mut summary = Summary::default();
    if words.is_empty() {
        return Ok(summary);
    }
    let mut batch = Batch::new();
    // A folder that cannot be opened at all is an error, not an empty result.
    fs::read_dir(root)?;
    let mut waiting = VecDeque::from([root.to_path_buf()]);
    'folders: while let Some(folder) = waiting.pop_front() {
        let Ok(items) = fs::read_dir(&folder) else {
            summary.unreadable += 1;
            continue;
        };
        for item in items {
            if cancel.load(Relaxed) {
                summary.cancelled = true;
                break 'folders;
            }
            let Ok(item) = item else { continue };
            let Ok(entry) = Entry::describe(&item) else { continue };
            if entry.hidden && !show_hidden {
                continue;
            }
            if entry.kind == Kind::Folder {
                waiting.push_back(item.path());
            }
            let name = entry.name.to_lowercase();
            if words.iter().all(|word| name.contains(word)) {
                if summary.found == limit {
                    summary.limited = true;
                    break 'folders;
                }
                summary.found += 1;
                batch.rows.push(Row::new(&folder, &entry));
            }
            if batch.is_due() {
                on_batch(batch.take());
            }
        }
    }
    if !batch.rows.is_empty() {
        on_batch(batch.take());
    }
    Ok(summary)
}

/// Groups results, so the window redraws about ten times a second and not once per file.
struct Batch {
    rows: Vec<Row>,
    since: Instant,
}

impl Batch {
    fn new() -> Self {
        Batch { rows: Vec::new(), since: Instant::now() }
    }

    fn is_due(&self) -> bool {
        self.rows.len() >= 500 || (!self.rows.is_empty() && self.since.elapsed() > Duration::from_millis(100))
    }

    fn take(&mut self) -> Vec<Row> {
        self.since = Instant::now();
        std::mem::take(&mut self.rows)
    }
}
