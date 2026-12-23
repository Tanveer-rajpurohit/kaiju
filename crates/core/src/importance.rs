//! How important a folder is, with a reason a person can understand.
//!
//! The list of things that are safe to clear is short on purpose. Anything unknown is the
//! user's choice, never "safe".

use serde::Serialize;
use std::path::{Path, PathBuf};

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Importance {
    SafeToClear,
    YourChoice,
    Keep,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
pub struct Label {
    pub importance: Importance,
    pub reason: &'static str,
}

/// The folders that decide a label. Passed in, so tests can use a made-up computer.
#[derive(Clone, Debug, Default)]
pub struct Places {
    pub home: PathBuf,
    /// Folders that only hold temporary files.
    pub temporary: Vec<PathBuf>,
    /// Folders where apps put caches: each child belongs to one app.
    pub caches: Vec<PathBuf>,
    /// Folders where apps keep settings and data: each child belongs to one app.
    pub app_data: Vec<PathBuf>,
    /// Folders the system or installed apps need.
    pub system: Vec<PathBuf>,
}

/// Rebuilt or downloaded again by the tool that made them. Below the home folder.
const HOME_CACHES: &[(&str, &str)] = &[
    (".npm/_cacache", "Downloaded npm packages. npm fetches them again when needed."),
    (".cargo/registry/cache", "Downloaded Rust packages. Cargo fetches them again when needed."),
    (".cargo/registry/src", "Unpacked Rust packages. Cargo makes them again when needed."),
    (".gradle/caches", "Gradle build cache. The next build makes it again and will be slower."),
    (".cache/pip", "Downloaded Python packages. pip fetches them again when needed."),
];

/// The same, below an app data folder such as AppData\Local.
const APP_CACHES: &[(&str, &str)] = &[
    ("npm-cache", "Downloaded npm packages. npm fetches them again when needed."),
    ("pip/cache", "Downloaded Python packages. pip fetches them again when needed."),
    ("go-build", "Go build cache. The next build makes it again."),
    ("CrashDumps", "Reports from apps that crashed. Only useful to someone fixing the crash."),
    ("D3DSCache", "Graphics cache. Games and apps make it again."),
    ("Google/Chrome/User Data/Default/Cache", "Saved parts of web pages. Chrome loads them again."),
    ("Google/Chrome/User Data/Default/Code Cache", "Prepared web page code. Chrome makes it again."),
    ("Microsoft/Edge/User Data/Default/Cache", "Saved parts of web pages. Edge loads them again."),
    ("Microsoft/Edge/User Data/Default/Code Cache", "Prepared web page code. Edge makes it again."),
];

const SYSTEM_FILES: &[(&str, &str)] = &[
    ("pagefile.sys", "Windows uses this as extra memory. Its size is set in System settings."),
    ("swapfile.sys", "Windows uses this as extra memory for apps."),
    ("hiberfil.sys", "Holds your open work while the PC hibernates. Turn off hibernation to remove it."),
    ("System Volume Information", "Restore points and system records. Managed by System Protection."),
    ("$Recycle.Bin", "Your Recycle Bin. Empty it to get this space back."),
];

/// Parts that other apps or the hardware rely on. Everything else is the person's own choice.
pub fn label_app(name: &str) -> Label {
    let name = name.to_lowercase();
    let shared = ["redistributable", "runtime", "webview2", "driver"];
    if name.starts_with("microsoft .net") || shared.iter().any(|word| name.contains(word)) {
        return Label { importance: Importance::Keep, reason: "Other apps or your hardware need it." };
    }
    Label { importance: Importance::YourChoice, reason: "An app. Remove it if you no longer use it." }
}

pub fn label(path: &Path, places: &Places) -> Label {
    use Importance::{Keep, SafeToClear, YourChoice};
    let say = |importance, reason| Label { importance, reason };

    // `..` could make a path look as if it were inside a safe folder.
    if !path.is_absolute() || path.components().any(|part| part.as_os_str() == "..") {
        return say(Keep, "Kaiju does not know this place.");
    }
    let top_level = path.parent().is_some_and(|parent| parent.parent().is_none());
    if let Some((_, reason)) = SYSTEM_FILES.iter().find(|(name, _)| top_level && is_named(path, name)) {
        return say(Keep, reason);
    }
    for temporary in &places.temporary {
        if inside_or_same(path, temporary) {
            return say(SafeToClear, "Temporary files. Anything used in the last day is left alone.");
        }
    }
    let home = HOME_CACHES.iter().map(|(at, why)| (places.home.join(at), why));
    let app = places.app_data.iter().flat_map(|root| APP_CACHES.iter().map(|(at, why)| (root.join(at), why)));
    if !places.home.as_os_str().is_empty() {
        if let Some((_, reason)) = home.chain(app).find(|(cache, _)| inside_or_same(path, cache)) {
            return say(SafeToClear, reason);
        }
    }
    for caches in &places.caches {
        if inside_or_same(path, caches) && path != caches {
            return say(SafeToClear, "Cache of an app. The app makes it again when needed.");
        }
    }
    if places.system.iter().any(|system| inside_or_same(path, system) || inside_or_same(system, path)) {
        return say(Keep, "Your system or installed apps need this.");
    }
    if is_named(path, "node_modules") {
        return say(
            YourChoice,
            "Packages of a project. Install them again with the project's package manager.",
        );
    }
    if is_named(path, "target") && path.with_file_name("Cargo.toml").is_file() {
        return say(YourChoice, "Build output of a Rust project. The next build makes it again.");
    }
    if places.app_data.iter().any(|root| inside_or_same(root, path)) {
        return say(Keep, "Holds the data of many apps. Open it to see each one.");
    }
    if places.app_data.iter().any(|root| inside_or_same(path, root)) || is_hidden_in_home(path, places) {
        return say(
            YourChoice,
            "Settings and data of an app. Removing it can sign you out or lose settings.",
        );
    }
    say(YourChoice, "Your own files.")
}

/// Tools keep their data in folders such as `.vscode` in the home folder.
fn is_hidden_in_home(path: &Path, places: &Places) -> bool {
    let inner = path.strip_prefix(&places.home).ok().and_then(|inner| inner.components().next());
    !places.home.as_os_str().is_empty()
        && inner.is_some_and(|first| first.as_os_str().to_string_lossy().starts_with('.'))
}

fn is_named(path: &Path, name: &str) -> bool {
    path.file_name().is_some_and(|found| found.eq_ignore_ascii_case(name))
}

/// Compares whole path parts. Windows and macOS ignore case in names.
fn inside_or_same(path: &Path, folder: &Path) -> bool {
    if folder.as_os_str().is_empty() {
        return false;
    }
    let mut parts = path.components();
    folder.components().all(|wanted| {
        parts.next().is_some_and(|part| {
            if cfg!(any(windows, target_os = "macos")) {
                part.as_os_str().to_string_lossy().to_lowercase()
                    == wanted.as_os_str().to_string_lossy().to_lowercase()
            } else {
                part == wanted
            }
        })
    })
}
