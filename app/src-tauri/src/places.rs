use crate::state::{work, Failure};
use kaiju_core::pathcode;
use serde::Serialize;
use std::path::Path;
use sysinfo::Disks;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Icon {
    Home,
    Desktop,
    Documents,
    Downloads,
    Pictures,
    Music,
    Videos,
}

#[derive(Serialize)]
pub struct Place {
    icon: Icon,
    name: String,
    path: String,
}

#[derive(Serialize)]
pub struct Drive {
    name: String,
    path: String,
    total: u64,
    free: u64,
}

#[derive(Serialize)]
pub struct Places {
    home: String,
    favourites: Vec<Place>,
    drives: Vec<Drive>,
}

#[tauri::command]
pub async fn places() -> Result<Places, Failure> {
    // Asking a sleeping or disconnected drive can take seconds.
    work(|| {
        let known = [
            (Icon::Desktop, "Desktop", dirs::desktop_dir()),
            (Icon::Documents, "Documents", dirs::document_dir()),
            (Icon::Downloads, "Downloads", dirs::download_dir()),
            (Icon::Pictures, "Pictures", dirs::picture_dir()),
            (Icon::Music, "Music", dirs::audio_dir()),
            (Icon::Videos, "Videos", dirs::video_dir()),
        ];
        let home = dirs::home_dir().map(|home| (Icon::Home, last_part(&home), home));
        // OneDrive can name the real folder in another language, so these use fixed names.
        let known = known.into_iter().filter_map(|(icon, name, path)| Some((icon, name.to_string(), path?)));
        let favourites = home
            .into_iter()
            .chain(known)
            .filter(|(_, _, path)| path.is_dir())
            .map(|(icon, name, path)| Place { icon, name, path: pathcode::encode(&path) })
            .collect();
        Ok(Places {
            home: dirs::home_dir().map(|home| pathcode::encode(&home)).unwrap_or_default(),
            favourites,
            drives: drives(),
        })
    })
    .await
}

fn last_part(path: &Path) -> String {
    path.file_name().unwrap_or(path.as_os_str()).to_string_lossy().into_owned()
}

fn drives() -> Vec<Drive> {
    // Without the list of drives the favourites are still useful, so this is not an error.
    let Ok(disks) = Disks::new_with_refreshed_list() else { return vec![] };
    let mut drives: Vec<Drive> = disks
        .iter()
        .filter(|disk| disk.total_space() > 0 && worth_showing(disk.mount_point()))
        .map(|disk| {
            let at = disk.mount_point();
            let letter = at.to_string_lossy();
            let letter = letter.trim_end_matches(['\\', '/']);
            let label = disk.name().to_string_lossy();
            let name = match (cfg!(windows), label.is_empty()) {
                (true, true) => format!("Local Disk ({letter})"),
                (true, false) => format!("{label} ({letter})"),
                (false, _) if at == Path::new("/") => "Computer".into(),
                (false, _) => last_part(at),
            };
            Drive {
                name,
                path: pathcode::encode(at),
                total: disk.total_space(),
                free: disk.available_space(),
            }
        })
        .collect();
    drives.sort_by(|a, b| a.path.cmp(&b.path));
    drives.dedup_by(|a, b| a.path == b.path);
    drives
}

/// Linux and macOS list many internal mounts that mean nothing to a person.
fn worth_showing(at: &Path) -> bool {
    cfg!(windows)
        || at == Path::new("/")
        || ["/Volumes", "/media", "/mnt", "/run/media"].iter().any(|parent| at.starts_with(parent))
}
