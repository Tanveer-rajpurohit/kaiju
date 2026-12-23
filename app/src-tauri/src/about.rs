//! Details of one item, for the side panel and the quick look.

use crate::state::{io_failure, path, work, App, Failure};
use image::ImageReader;
use kaiju_core::preview::{self, Text};
use kaiju_core::space::{self, Progress};
use serde::Serialize;
use std::fs;
use std::path::Path;
use std::sync::atomic::Ordering::Relaxed;
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Manager};

#[derive(Serialize)]
pub struct About {
    size: u64,
    created: Option<i64>,
    modified: Option<i64>,
    /// Width and height of a picture.
    pixels: Option<(u32, u32)>,
    /// How many items are directly inside a folder.
    items: Option<usize>,
    locked: bool,
}

fn milliseconds(time: std::io::Result<SystemTime>) -> Option<i64> {
    i64::try_from(time.ok()?.duration_since(UNIX_EPOCH).ok()?.as_millis()).ok()
}

#[tauri::command]
pub async fn about(item: String) -> Result<About, Failure> {
    let item = path(&item)?;
    work(move || {
        let facts = fs::metadata(&item).map_err(io_failure(item.clone()))?;
        Ok(About {
            size: facts.len(),
            created: milliseconds(facts.created()),
            modified: milliseconds(facts.modified()),
            pixels: if facts.is_file() { pixels(&item) } else { None },
            items: fs::read_dir(&item).ok().map(Iterator::count),
            locked: facts.permissions().readonly(),
        })
    })
    .await
}

fn pixels(path: &Path) -> Option<(u32, u32)> {
    // The name decides, so a large file of another type is not opened.
    let reader = ImageReader::open(path).ok()?;
    reader.format()?;
    reader.with_guessed_format().ok()?.into_dimensions().ok()
}

#[tauri::command]
pub async fn text(item: String) -> Result<Option<Text>, Failure> {
    let item = path(&item)?;
    work(move || preview::text(&item).map_err(io_failure(item))).await
}

/// The size of everything in a folder. A new request with the same job name ends the old one.
#[tauri::command]
pub async fn folder_size(app: AppHandle, folder: String, job: String) -> Result<u64, Failure> {
    let folder = path(&folder)?;
    work(move || {
        let app = app.state::<App>();
        measure(&app, &folder, job).map_err(io_failure(folder.clone()))
    })
    .await
}

fn measure(app: &App, folder: &Path, job: String) -> std::io::Result<u64> {
    let cancel = app.start(job.clone());
    let progress = Progress::default();
    let (finished, wait) = std::sync::mpsc::channel::<()>();
    let result = std::thread::scope(|scope| {
        let (cancel, progress) = (&cancel, &progress);
        scope.spawn(move || {
            // Ends as soon as the measuring does.
            while wait.recv_timeout(Duration::from_millis(100))
                == Err(std::sync::mpsc::RecvTimeoutError::Timeout)
            {
                progress.cancel.store(cancel.load(Relaxed), Relaxed);
            }
        });
        let result = space::scan(folder, progress);
        drop(finished);
        result
    });
    app.finish(&job, &cancel);
    result.map(|scan| scan.root.size)
}
