use crate::state::{io_failure, path, work, App, Failure};
use kaiju_core::bin::SystemBin;
use kaiju_core::importance::{label, Label, Places};
use kaiju_core::space::{self, Node, Progress, Scan};
use kaiju_core::{cleanup, pathcode};
use serde::Serialize;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering::Relaxed};
use std::time::{Duration, SystemTime};
use tauri::ipc::Channel;
use tauri::{AppHandle, Manager, State};

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Item {
    path: String,
    name: String,
    size: u64,
    files: u64,
    is_folder: bool,
    #[serde(flatten)]
    label: Label,
}

#[derive(Serialize)]
pub struct Measured {
    #[serde(flatten)]
    whole: Item,
    items: Vec<Item>,
    unreadable: usize,
    /// The first of them, to show by name.
    unread: Vec<String>,
}

#[derive(Clone, Serialize)]
pub struct Count {
    files: u64,
    bytes: u64,
}

fn item(node: &Node, places: &Places) -> Item {
    Item {
        path: pathcode::encode(&node.path),
        name: node.path.file_name().unwrap_or(node.path.as_os_str()).to_string_lossy().into_owned(),
        size: node.size,
        files: node.files,
        is_folder: node.is_folder,
        label: label(&node.path, places),
    }
}

/// A whole drive can have thousands, which nobody reads.
const UNREAD_SHOWN: usize = 200;

fn measured(scan: &Scan, at: &Path) -> Option<Measured> {
    let places = known_places();
    let node = scan.root.find(at)?;
    let unread: Vec<_> = scan.unreadable.iter().filter(|path| path.starts_with(at)).collect();
    Some(Measured {
        whole: item(node, &places),
        items: node.children.iter().map(|child| item(child, &places)).collect(),
        unreadable: unread.len(),
        unread: unread.iter().take(UNREAD_SHOWN).map(|path| pathcode::encode(path)).collect(),
    })
}

#[tauri::command]
pub async fn scan(app: AppHandle, folder: String, progress: Channel<Count>) -> Result<Measured, Failure> {
    let folder = path(&folder)?;
    work(move || {
        let app = app.state::<App>();
        let cancel = app.start("scan".into());
        let counting = Progress::default();
        let finished = AtomicBool::new(false);
        let result = std::thread::scope(|scope| {
            scope.spawn(|| {
                while !finished.load(Relaxed) {
                    counting.cancel.store(cancel.load(Relaxed), Relaxed);
                    let count =
                        Count { files: counting.files.load(Relaxed), bytes: counting.bytes.load(Relaxed) };
                    let _ = progress.send(count);
                    std::thread::sleep(Duration::from_millis(100));
                }
            });
            let result = space::scan(&folder, &counting);
            finished.store(true, Relaxed);
            result
        });
        app.finish("scan", &cancel);
        let scan = result.map_err(io_failure(folder.clone()))?;
        let answer = measured(&scan, &folder);
        app.set_scan(scan);
        answer.ok_or_else(|| io_failure(folder)(std::io::ErrorKind::NotFound.into()))
    })
    .await
}

/// Looks inside a folder of the last scan without scanning again.
#[tauri::command]
pub fn children(app: State<App>, folder: &str) -> Result<Option<Measured>, Failure> {
    let folder = path(folder)?;
    Ok(app.scan().and_then(|scan| measured(&scan, &folder)))
}

#[derive(Serialize)]
pub struct ClearedCount {
    cleared: usize,
    kept: usize,
}

/// The engine checks again that the folder is safe to clear.
#[tauri::command]
pub async fn clear(app: AppHandle, folder: String) -> Result<ClearedCount, Failure> {
    let folder = path(&folder)?;
    work(move || {
        let cleared = cleanup::clear(&folder, &known_places(), &SystemBin, SystemTime::now())?;
        let count = ClearedCount { cleared: cleared.done.len(), kept: cleared.kept.len() };
        app.state::<App>().remember(cleared.done);
        Ok(count)
    })
    .await
}

fn known_places() -> Places {
    let home = dirs::home_dir().unwrap_or_default();
    let real = |path: PathBuf| path.canonicalize().map(cleanup::without_prefix).unwrap_or(path);
    let some = |paths: Vec<Option<PathBuf>>| paths.into_iter().flatten().collect::<Vec<_>>();
    if cfg!(windows) {
        let from = |name: &str| std::env::var_os(name).map(PathBuf::from);
        Places {
            // Windows often gives this one in its short form, such as C:\Users\TANVE~1.
            temporary: vec![real(std::env::temp_dir())],
            caches: vec![],
            app_data: some(vec![dirs::data_local_dir(), dirs::data_dir()]),
            system: some(vec![
                from("SystemRoot"),
                from("ProgramFiles"),
                from("ProgramFiles(x86)"),
                from("ProgramData"),
            ]),
            home,
        }
    } else {
        let system = [
            "/System",
            "/Library",
            "/Applications",
            "/usr",
            "/bin",
            "/sbin",
            "/etc",
            "/lib",
            "/boot",
            "/var",
            "/opt",
            "/snap",
        ];
        Places {
            // /tmp is shared with other programs and users, so it is not offered.
            temporary: vec![],
            caches: some(vec![dirs::cache_dir()]),
            app_data: some(vec![dirs::data_dir(), dirs::config_dir()]),
            system: system.map(PathBuf::from).into(),
            home,
        }
    }
}
