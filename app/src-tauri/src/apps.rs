//! Installed apps and the space each one really takes, its hidden data included.

use crate::state::{work, App, Failure};
use kaiju_core::importance::{label_app, Label};
use kaiju_core::pathcode;
use kaiju_core::space::{self, Progress};
use serde::Serialize;
use std::path::{Path, PathBuf};
use std::sync::atomic::Ordering::Relaxed;
use tauri::ipc::Channel;
use tauri::{AppHandle, Manager};

#[derive(Clone, Default)]
pub struct Installed {
    name: String,
    maker: String,
    folder: Option<PathBuf>,
    /// A file that holds the app's icon.
    icon: Option<PathBuf>,
    /// What the app's installer wrote down. Used only when the folder is unknown.
    claimed: u64,
}

#[derive(Serialize)]
pub struct Row {
    name: String,
    maker: String,
    path: Option<String>,
    icon: Option<String>,
    size: u64,
    /// Settings and caches in the hidden app data folders.
    data: u64,
    data_path: Option<String>,
    /// True when `size` is only the installer's own number.
    guessed: bool,
    /// Places inside that could not be opened, so the real size is larger.
    unreadable: usize,
    #[serde(flatten)]
    label: Label,
}

/// Sends each app as soon as it is measured.
#[tauri::command]
pub async fn apps(app: AppHandle, found: Channel<Row>) -> Result<(), Failure> {
    work(move || {
        let app = app.state::<App>();
        let cancel = app.start("apps".into());
        let data_folders: Vec<PathBuf> =
            [dirs::data_local_dir(), dirs::data_dir()].into_iter().flatten().collect();
        for one in installed() {
            if cancel.load(Relaxed) {
                break;
            }
            let measure = |path: &Path| {
                space::scan(path, &Progress::default())
                    .map_or((0, 1), |scan| (scan.root.size, scan.unreadable.len()))
            };
            let folder = one.folder.clone().filter(|folder| is_its_own(folder));
            let data = data_of(&one, &data_folders);
            let measured = folder.as_deref().map(measure);
            let (data_size, data_unreadable) = data.as_deref().map(measure).unwrap_or_default();
            let _ = found.send(Row {
                size: measured.map_or(one.claimed, |(size, _)| size),
                unreadable: measured.map_or(0, |(_, unreadable)| unreadable) + data_unreadable,
                guessed: measured.is_none(),
                data: data_size,
                data_path: data.as_deref().map(pathcode::encode),
                path: folder.as_deref().map(pathcode::encode),
                icon: one.icon.as_deref().map(pathcode::encode),
                label: label_app(&one.name),
                name: one.name,
                maker: one.maker,
            });
        }
        app.finish("apps", &cancel);
        Ok(())
    })
    .await
}

/// Some installers give a shared folder such as `C:\Program Files`, or a whole drive.
fn is_its_own(folder: &Path) -> bool {
    let shared = ["program files", "program files (x86)", "windows", "system32", "programs", "users"];
    let name = folder.file_name().map(|name| name.to_string_lossy().to_lowercase());
    folder.is_dir() && name.is_some_and(|name| !shared.contains(&name.as_str()))
}

/// Only an exact name counts, so one app's data is never shown as another's.
fn data_of(app: &Installed, folders: &[PathBuf]) -> Option<PathBuf> {
    let own = app
        .folder
        .as_ref()
        .and_then(|folder| folder.file_name())
        .map(|name| name.to_string_lossy().into_owned());
    let names = [Some(app.name.clone()), own, Some(format!("{}/{}", app.maker, app.name))];
    names
        .iter()
        .flatten()
        .filter(|name| !name.is_empty() && !name.contains("..") && !name.starts_with('/'))
        .flat_map(|name| folders.iter().map(move |folder| folder.join(name)))
        // Many apps are installed beside the data of others. That folder is the app, not its data.
        .find(|folder| folder.is_dir() && app.folder.as_ref() != Some(folder))
}

/// Opens the system's own page for removing apps.
#[tauri::command]
pub async fn manage_apps() -> Result<(), Failure> {
    work(|| {
        let page = if cfg!(windows) { "ms-settings:appsfeatures" } else { "/Applications" };
        tauri_plugin_opener::open_url(page, None::<&str>)
            .map_err(|error| crate::state::io_failure(page.into())(std::io::Error::other(error)))
    })
    .await
}

#[cfg(target_os = "macos")]
fn installed() -> Vec<Installed> {
    let folders =
        [Some(PathBuf::from("/Applications")), dirs::home_dir().map(|home| home.join("Applications"))];
    let items =
        folders.into_iter().flatten().filter_map(|folder| std::fs::read_dir(folder).ok()).flatten().flatten();
    items
        .map(|item| item.path())
        .filter(|path| path.extension().is_some_and(|extension| extension == "app"))
        .map(|path| Installed {
            name: path.file_stem().unwrap_or_default().to_string_lossy().into_owned(),
            folder: Some(path),
            ..Installed::default()
        })
        .collect()
}

/// Debian and Ubuntu packages that put an app in the menu. Other systems keep other lists.
#[cfg(target_os = "linux")]
fn installed() -> Vec<Installed> {
    let Ok(list) = std::fs::read_to_string("/var/lib/dpkg/status") else { return vec![] };
    list.split("\n\n")
        .filter_map(|about| {
            let value = |key: &str| about.lines().find_map(|line| line.strip_prefix(key)).map(str::trim);
            let name = value("Package:")?;
            let files = std::fs::read_to_string(format!("/var/lib/dpkg/info/{name}.list")).ok()?;
            files
                .lines()
                .any(|file| file.starts_with("/usr/share/applications/") && file.ends_with(".desktop"))
                .then(|| Installed {
                    name: name.to_owned(),
                    claimed: value("Installed-Size:")
                        .and_then(|size| size.parse::<u64>().ok())
                        .unwrap_or_default()
                        * 1024,
                    ..Installed::default()
                })
        })
        .collect()
}

#[cfg(windows)]
fn installed() -> Vec<Installed> {
    use windows_sys::Win32::System::Registry::{
        HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE, KEY_WOW64_32KEY, KEY_WOW64_64KEY,
    };
    const LIST: &str = r"Software\Microsoft\Windows\CurrentVersion\Uninstall";
    let mut apps: Vec<Installed> = Vec::new();
    for (root, view) in
        [(HKEY_LOCAL_MACHINE, KEY_WOW64_64KEY), (HKEY_LOCAL_MACHINE, KEY_WOW64_32KEY), (HKEY_CURRENT_USER, 0)]
    {
        let Some(list) = registry::Key::open(root, LIST, view) else { continue };
        for key in list.children().iter().filter_map(|name| list.child(name, view)) {
            let name = key.text("DisplayName").unwrap_or_default();
            // Parts of Windows, and updates to other apps, are not apps.
            if name.is_empty()
                || key.number("SystemComponent") == Some(1)
                || key.text("ParentKeyName").is_some()
            {
                continue;
            }
            let icon = key.text("DisplayIcon").map(|icon| {
                let file = icon.rsplit_once(',').filter(|(_, index)| index.trim().parse::<i32>().is_ok());
                PathBuf::from(file.map_or(icon.as_str(), |(file, _)| file).trim_matches('"'))
            });
            let icon = icon.filter(|icon| icon.is_absolute() && !is_network(icon) && icon.is_file());
            let folder = key.text("InstallLocation").map(|folder| PathBuf::from(folder.trim_matches('"')));
            let folder = folder
                .filter(|folder| folder.is_absolute() && !is_network(folder) && folder.is_dir())
                .or_else(|| Some(icon.as_ref()?.parent()?.to_path_buf()).filter(|at| !in_windows(at)));
            let new = Installed {
                name,
                maker: key.text("Publisher").unwrap_or_default(),
                // The same folder written with and without a last `\` must compare equal.
                folder: folder.map(|folder| folder.components().collect()),
                icon,
                claimed: u64::from(key.number("EstimatedSize").unwrap_or_default()) * 1024,
            };
            let known =
                |old: &Installed| old.name == new.name || (new.folder.is_some() && old.folder == new.folder);
            if !apps.iter().any(known) {
                apps.push(new);
            }
        }
    }
    apps
}

#[cfg(windows)]
fn is_network(path: &Path) -> bool {
    path.to_string_lossy().replace('/', r"\").starts_with(r"\\")
}

#[cfg(windows)]
fn in_windows(path: &Path) -> bool {
    let is = |name: &str| std::env::var_os(name).is_some_and(|root| path.starts_with(root));
    // Installers keep a copy of the icon here, which says nothing about the app's folder.
    is("SystemRoot") || path.components().any(|part| part.as_os_str().eq_ignore_ascii_case("Package Cache"))
}

#[cfg(windows)]
mod registry {
    use std::ptr::{null, null_mut};
    use windows_sys::Win32::System::Registry::{
        RegCloseKey, RegEnumKeyExW, RegGetValueW, RegOpenKeyExW, HKEY, KEY_READ, RRF_RT_REG_DWORD,
        RRF_RT_REG_SZ,
    };

    pub struct Key(HKEY);

    impl Drop for Key {
        fn drop(&mut self) {
            unsafe { RegCloseKey(self.0) };
        }
    }

    fn wide(text: &str) -> Vec<u16> {
        text.encode_utf16().chain([0]).collect()
    }

    impl Key {
        pub fn open(root: HKEY, path: &str, view: u32) -> Option<Key> {
            let mut key = null_mut();
            let result = unsafe { RegOpenKeyExW(root, wide(path).as_ptr(), 0, KEY_READ | view, &mut key) };
            (result == 0).then_some(Key(key))
        }

        pub fn child(&self, name: &str, view: u32) -> Option<Key> {
            Key::open(self.0, name, view)
        }

        pub fn children(&self) -> Vec<String> {
            let mut names = Vec::new();
            for index in 0.. {
                // The longest name Windows allows here is 255.
                let mut name = [0u16; 256];
                let mut length = name.len() as u32;
                let result = unsafe {
                    RegEnumKeyExW(
                        self.0,
                        index,
                        name.as_mut_ptr(),
                        &mut length,
                        null(),
                        null_mut(),
                        null_mut(),
                        null_mut(),
                    )
                };
                if result != 0 {
                    break;
                }
                names.push(String::from_utf16_lossy(&name[..length as usize]));
            }
            names
        }

        pub fn text(&self, name: &str) -> Option<String> {
            let mut buffer = [0u16; 1024];
            let mut bytes = size_of_val(&buffer) as u32;
            let result = unsafe {
                RegGetValueW(
                    self.0,
                    null(),
                    wide(name).as_ptr(),
                    RRF_RT_REG_SZ,
                    null_mut(),
                    buffer.as_mut_ptr().cast(),
                    &mut bytes,
                )
            };
            let end = buffer.iter().position(|unit| *unit == 0)?;
            let text = String::from_utf16_lossy(&buffer[..end]).trim().to_owned();
            (result == 0 && !text.is_empty()).then_some(text)
        }

        pub fn number(&self, name: &str) -> Option<u32> {
            let mut value = 0u32;
            let mut bytes = size_of::<u32>() as u32;
            let result = unsafe {
                RegGetValueW(
                    self.0,
                    null(),
                    wide(name).as_ptr(),
                    RRF_RT_REG_DWORD,
                    null_mut(),
                    (&raw mut value).cast(),
                    &mut bytes,
                )
            };
            (result == 0).then_some(value)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn data_is_found_even_when_the_app_lives_beside_it() {
        let dir = tempfile::tempdir().unwrap();
        let (local, roaming) = (dir.path().join("Local"), dir.path().join("Roaming"));
        for folder in [local.join("Chat"), roaming.join("Chat"), roaming.join("Maker/Draw")] {
            std::fs::create_dir_all(folder).unwrap();
        }
        let folders = [local.clone(), roaming.clone()];
        let app = |name: &str, folder: Option<PathBuf>| Installed {
            name: name.into(),
            maker: "Maker".into(),
            folder,
            ..Installed::default()
        };
        assert_eq!(data_of(&app("Chat", Some(local.join("Chat"))), &folders), Some(roaming.join("Chat")));
        assert_eq!(data_of(&app("Draw", None), &folders), Some(roaming.join("Maker/Draw")));
        assert_eq!(data_of(&app("Cha", None), &folders), None);
        assert_eq!(data_of(&app("../Roaming", None), &folders), None);
    }
}
