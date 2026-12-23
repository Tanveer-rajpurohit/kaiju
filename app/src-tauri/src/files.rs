use crate::state::{io_failure, path, work, App, Failure};
use kaiju_core::bin::SystemBin;
use kaiju_core::cleanup::without_prefix;
use kaiju_core::listing::{self, Listing, Order, Row};
use kaiju_core::ops::{self, Done, OnClash, Problem, ProblemKind, Step, Watch};
use kaiju_core::space::{self, Progress};
use kaiju_core::{pathcode, search};
use serde::Serialize;
use std::io;
use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering::Relaxed};
use std::sync::Mutex;
use std::time::{Duration, Instant};
use sysinfo::Disks;
use tauri::ipc::Channel;
use tauri::{AppHandle, Manager, State};

/// Enough rows to fill a tall screen.
const FIRST_ROWS: usize = 200;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Folder {
    path: String,
    name: String,
    parent: Option<String>,
    /// From the drive down to this folder.
    trail: Vec<Crumb>,
    total: usize,
    unreadable: usize,
    rows: Vec<Row>,
}

#[derive(Serialize)]
pub struct Crumb {
    name: String,
    path: String,
}

/// Quick rows to show while `open_folder` reads the rest. `None` when the order needs everything.
#[tauri::command]
pub async fn first_rows(folder: String, hidden: bool, order: Order) -> Result<Option<Vec<Row>>, Failure> {
    let folder = path(&folder)?;
    work(move || listing::first_rows(&folder, hidden, order, FIRST_ROWS).map_err(io_failure(folder))).await
}

#[tauri::command]
pub async fn open_folder(
    app: AppHandle,
    pane: String,
    folder: String,
    hidden: bool,
    order: Order,
) -> Result<Folder, Failure> {
    let folder = path(&folder)?;
    work(move || {
        let app = app.state::<App>();
        let job = format!("open {pane}");
        let cancel = app.start(job.clone());
        let read = Listing::read(&folder, hidden, order, &cancel);
        let replaced = cancel.load(Relaxed);
        app.finish(&job, &cancel);
        let listing = read.map_err(io_failure(folder.clone()))?;
        // The user already went somewhere else, so this must not replace the newer folder.
        if replaced {
            return Err(io_failure(folder)(io::ErrorKind::Interrupted.into()));
        }
        let opened = Folder {
            path: pathcode::encode(&folder),
            name: name_of(&folder),
            parent: folder.parent().map(pathcode::encode),
            trail: trail(&folder),
            total: listing.entries().len(),
            unreadable: listing.unreadable,
            rows: listing.rows(0, FIRST_ROWS),
        };
        app.set_listing(pane, Some(listing));
        Ok(opened)
    })
    .await
}

fn name_of(path: &Path) -> String {
    path.file_name().unwrap_or(path.as_os_str()).to_string_lossy().trim_end_matches('\\').to_owned()
}

fn trail(folder: &Path) -> Vec<Crumb> {
    let mut trail: Vec<_> = folder
        .ancestors()
        .filter(|part| !part.as_os_str().is_empty())
        .map(|part| Crumb { name: name_of(part), path: pathcode::encode(part) })
        .collect();
    trail.reverse();
    trail
}

#[tauri::command]
pub fn rows(app: State<App>, pane: &str, start: usize, count: usize) -> Vec<Row> {
    app.listing(pane).map(|listing| listing.rows(start, count.min(1_000))).unwrap_or_default()
}

/// Paths of a range, for selecting rows that were never on screen.
#[tauri::command]
pub fn paths(app: State<App>, pane: &str, start: usize, count: usize) -> Vec<String> {
    let Some(listing) = app.listing(pane) else { return vec![] };
    listing
        .entries()
        .iter()
        .skip(start)
        .take(count)
        .map(|entry| pathcode::encode(&listing.path(entry)))
        .collect()
}

/// The next row whose name starts with `text`, looking from `start` and then around.
#[tauri::command]
pub fn jump(app: State<App>, pane: &str, start: usize, text: &str) -> Option<usize> {
    let listing = app.listing(pane)?;
    let entries = listing.entries();
    let text = text.to_lowercase();
    (0..entries.len())
        .map(|step| (start + step) % entries.len())
        .find(|at| entries[*at].name.to_lowercase().starts_with(&text))
}

#[tauri::command]
pub fn close_folder(app: State<App>, pane: String) {
    app.set_listing(pane, None);
}

/// Runs one quick action, remembers it for undo and says where the result is.
async fn act(
    app: AppHandle,
    run: impl FnOnce() -> Result<Done, Problem> + Send + 'static,
) -> Result<Option<String>, Failure> {
    work(move || {
        let done = run()?;
        let place = place_of(&done);
        app.state::<App>().remember(vec![done]);
        Ok(place)
    })
    .await
}

fn place_of(done: &Done) -> Option<String> {
    match done {
        Done::Created(path) | Done::Copied { to: path } | Done::Moved { to: path, .. } => {
            Some(pathcode::encode(path))
        }
        Done::Binned { .. } => None,
    }
}

#[tauri::command]
pub async fn new_folder(app: AppHandle, folder: String, name: String) -> Result<Option<String>, Failure> {
    let folder = path(&folder)?;
    act(app, move || ops::new_folder(&folder, &name)).await
}

#[tauri::command]
pub async fn rename(app: AppHandle, item: String, name: String) -> Result<Option<String>, Failure> {
    let item = path(&item)?;
    act(app, move || ops::rename(&item, &name)).await
}

#[derive(Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Outcome {
    /// Where the finished items are now.
    placed: Vec<String>,
    finished: usize,
    failed: Vec<Failed>,
    cancelled: bool,
}

#[derive(Serialize)]
pub struct Failed {
    item: String,
    #[serde(flatten)]
    failure: Failure,
}

/// Goes through the items one by one. A problem with one does not stop the others, and what
/// did finish can always be undone.
fn each(
    app: &App,
    items: Vec<String>,
    cancel: &AtomicBool,
    run: impl Fn(&Path) -> Result<Vec<Done>, Problem>,
) -> Outcome {
    let mut outcome = Outcome::default();
    let mut all_done = Vec::new();
    for item in items {
        if cancel.load(Relaxed) {
            outcome.cancelled = true;
            break;
        }
        match path(&item).and_then(|path| run(&path).map_err(Failure::from)) {
            Ok(done) => {
                outcome.finished += 1;
                outcome.placed.extend(done.iter().filter_map(place_of));
                all_done.extend(done);
            }
            Err(failure) if failure.kind == ProblemKind::Cancelled => {
                outcome.cancelled = true;
                break;
            }
            Err(failure) => outcome.failed.push(Failed { item, failure }),
        }
    }
    app.remember(all_done);
    outcome
}

#[tauri::command]
pub async fn duplicate(app: AppHandle, items: Vec<String>) -> Result<Outcome, Failure> {
    work(move || {
        let never = AtomicBool::new(false);
        let folder = items.first().and_then(|item| path(item).ok()?.parent().map(Path::to_path_buf));
        if let Some(short) = folder.and_then(|folder| missing_space(&items, &folder, false, &never)) {
            return Err(short);
        }
        Ok(each(&app.state::<App>(), items, &never, |item| ops::duplicate(item, &()).map(|done| vec![done])))
    })
    .await
}

#[tauri::command]
pub async fn delete(app: AppHandle, items: Vec<String>) -> Result<Outcome, Failure> {
    work(move || {
        let never = AtomicBool::new(false);
        Ok(each(&app.state::<App>(), items, &never, |item| {
            ops::delete(item, &SystemBin).map(|done| vec![done])
        }))
    })
    .await
}

/// Reports copied bytes about ten times a second and stops when cancelled.
struct Reporter<'a> {
    cancel: &'a AtomicBool,
    channel: Channel<u64>,
    sent: Mutex<(u64, Instant)>,
}

impl Watch for Reporter<'_> {
    fn step(&self, step: Step, _: &Path) -> io::Result<()> {
        // Once originals are being removed the copy is complete, and stopping halfway would
        // only leave some items in both places.
        if step != Step::RemoveOriginal && self.cancel.load(Relaxed) {
            return Err(io::ErrorKind::Interrupted.into());
        }
        if let (Step::Write(bytes), Ok(mut sent)) = (step, self.sent.lock()) {
            sent.0 += bytes;
            if sent.1.elapsed() > Duration::from_millis(100) {
                sent.1 = Instant::now();
                // The window may be gone. The copy should still finish.
                let _ = self.channel.send(sent.0);
            }
        }
        Ok(())
    }
}

#[tauri::command]
pub async fn transfer(
    app: AppHandle,
    job: String,
    items: Vec<String>,
    folder: String,
    moving: bool,
    clash: OnClash,
    progress: Channel<u64>,
) -> Result<Outcome, Failure> {
    let folder = path(&folder)?;
    work(move || {
        let app = app.state::<App>();
        let cancel = app.start(job.clone());
        let watch = Reporter { cancel: &cancel, channel: progress, sent: Mutex::new((0, Instant::now())) };
        let run = if moving { ops::move_into } else { ops::copy_into };
        if let Some(short) = missing_space(&items, &folder, moving, &cancel) {
            app.finish(&job, &cancel);
            return Err(short);
        }
        let outcome = each(&app, items, &cancel, |item| run(item, &folder, clash, &SystemBin, &watch));
        app.finish(&job, &cancel);
        Ok(outcome)
    })
    .await
}

/// Says so before a copy starts when it cannot fit. Unknown sizes are left for the copy itself,
/// which also stops safely on a full disk.
fn missing_space(items: &[String], folder: &Path, moving: bool, cancel: &AtomicBool) -> Option<Failure> {
    let disks = Disks::new_with_refreshed_list().ok()?;
    let disk_of = |path: &Path| {
        let path = path.canonicalize().map(without_prefix).ok()?;
        disks
            .iter()
            .filter(|disk| path.starts_with(disk.mount_point()))
            .max_by_key(|disk| disk.mount_point().as_os_str().len())
    };
    let target = disk_of(folder)?;
    let mut needed = 0;
    for item in items.iter().filter_map(|item| path(item).ok()) {
        // A move on the same disk only changes a name.
        if moving && disk_of(&item).is_some_and(|disk| disk.mount_point() == target.mount_point()) {
            continue;
        }
        if cancel.load(Relaxed) {
            return None;
        }
        let about = item.symlink_metadata().ok()?;
        needed += if about.is_dir() {
            space::scan(&item, &Progress::default()).ok()?.root.size
        } else {
            about.len()
        };
    }
    too_big(needed, target.available_space())
}

fn too_big(needed: u64, free: u64) -> Option<Failure> {
    (needed > free).then(|| Failure {
        kind: ProblemKind::Full,
        message: format!(
            "Not enough space. This needs {} more. Nothing was copied.",
            in_words(needed - free)
        ),
    })
}

fn in_words(bytes: u64) -> String {
    const GB: u64 = 1024 * 1024 * 1024;
    if bytes >= GB {
        format!("{:.1} GB", bytes as f64 / GB as f64)
    } else {
        format!("{} MB", bytes.div_ceil(1024 * 1024))
    }
}

/// Reverses the last action. Returns false when there is nothing to undo.
#[tauri::command]
pub async fn undo(app: AppHandle) -> Result<bool, Failure> {
    work(move || {
        let app = app.state::<App>();
        let Some(mut action) = app.last_action() else { return Ok(false) };
        while let Some(done) = action.last() {
            if let Err(problem) = ops::undo(done, &SystemBin, &()) {
                // Keep the rest, so the user can fix the cause and undo again.
                app.remember(action);
                return Err(problem.into());
            }
            action.pop();
        }
        Ok(true)
    })
    .await
}

#[tauri::command]
pub fn cancel(app: State<App>, job: &str) {
    app.cancel(job);
}

#[derive(Serialize)]
pub struct Searched {
    found: usize,
    unreadable: usize,
    limited: bool,
    cancelled: bool,
}

#[tauri::command]
pub async fn search(
    app: AppHandle,
    folder: String,
    words: String,
    hidden: bool,
    results: Channel<Vec<Row>>,
) -> Result<Searched, Failure> {
    const LIMIT: usize = 5_000;
    let folder = path(&folder)?;
    work(move || {
        let app = app.state::<App>();
        let cancel = app.start("search".into());
        let summary = search::by_name(&folder, &words, hidden, LIMIT, &cancel, |rows| {
            let _ = results.send(rows);
        });
        app.finish("search", &cancel);
        let search::Summary { found, unreadable, limited, cancelled } =
            summary.map_err(io_failure(folder))?;
        Ok(Searched { found, unreadable, limited, cancelled })
    })
    .await
}

/// Opens a file in its usual app. Only ever called for a double click or Enter.
#[tauri::command]
pub async fn open_item(item: String) -> Result<(), Failure> {
    let item = path(&item)?;
    work(move || {
        tauri_plugin_opener::open_path(&item, None::<&str>)
            .map_err(|error| io_failure(item)(io::Error::other(error)))
    })
    .await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn says_how_much_space_is_missing_before_copying() {
        const GB: u64 = 1024 * 1024 * 1024;
        assert!(too_big(GB, GB).is_none());
        let short = too_big(3 * GB, GB / 2).unwrap();
        assert_eq!(short.kind, ProblemKind::Full);
        assert!(short.message.contains("2.5 GB more"), "{}", short.message);

        let dir = tempfile::tempdir().unwrap();
        std::fs::write(dir.path().join("small.txt"), "small").unwrap();
        let items = [pathcode::encode(&dir.path().join("small.txt"))];
        assert!(missing_space(&items, dir.path(), false, &AtomicBool::new(false)).is_none());
    }
}
