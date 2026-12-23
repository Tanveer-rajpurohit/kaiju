//! G10: measuring space and saying how important it is.
mod common;

use common::link_folder;
use kaiju_core::importance::{label, Importance, Places};
use kaiju_core::space::{scan, Progress};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::Ordering::Relaxed;

const MB: usize = 1024 * 1024;

#[test]
fn ranks_the_largest_first_and_counts_hidden_items() {
    let dir = tempfile::tempdir().unwrap();
    fs::create_dir_all(dir.path().join("small/inner")).unwrap();
    fs::create_dir(dir.path().join(".hidden")).unwrap();
    fs::write(dir.path().join("small/inner/a"), vec![1; 2 * MB]).unwrap();
    fs::write(dir.path().join(".hidden/b"), vec![1; 5 * MB]).unwrap();
    fs::write(dir.path().join("tiny"), "x").unwrap();
    let progress = Progress::default();
    let found = scan(dir.path(), &progress).unwrap();
    let ranked: Vec<_> = found.root.children.iter().map(|node| node.path.file_name().unwrap()).collect();
    assert_eq!(ranked, [".hidden", "small"]);
    // Block sizes differ between drives, so allow a little extra.
    let expected = 7 * MB as u64;
    assert!((expected..expected + 64 * 1024).contains(&found.root.size), "{}", found.root.size);
    assert_eq!(found.root.files, 3);
    assert_eq!(progress.bytes.load(Relaxed), found.root.size);
    let inner = dir.path().join("small/inner/a");
    assert!(found.root.find(&inner).is_some_and(|node| !node.is_folder));
}

#[test]
fn a_link_adds_nothing_and_cannot_loop() {
    let dir = tempfile::tempdir().unwrap();
    fs::create_dir(dir.path().join("real")).unwrap();
    fs::write(dir.path().join("real/a"), vec![1; 2 * MB]).unwrap();
    link_folder(dir.path(), &dir.path().join("real/loop"));
    assert_eq!(scan(dir.path(), &Progress::default()).unwrap().root.files, 1);
}

#[cfg(unix)]
#[test]
fn one_file_with_two_names_counts_once() {
    let dir = tempfile::tempdir().unwrap();
    fs::write(dir.path().join("a"), vec![1; 2 * MB]).unwrap();
    fs::hard_link(dir.path().join("a"), dir.path().join("b")).unwrap();
    assert!(scan(dir.path(), &Progress::default()).unwrap().root.size < 3 * MB as u64);
}

#[cfg(unix)]
#[test]
fn a_folder_it_cannot_open_is_listed() {
    use std::os::unix::fs::PermissionsExt;
    let dir = tempfile::tempdir().unwrap();
    let secret = dir.path().join("secret");
    fs::create_dir(&secret).unwrap();
    fs::set_permissions(&secret, fs::Permissions::from_mode(0o000)).unwrap();
    let found = scan(dir.path(), &Progress::default()).unwrap();
    fs::set_permissions(&secret, fs::Permissions::from_mode(0o700)).unwrap();
    assert_eq!(found.unreadable, [secret]);
}

#[test]
fn a_scan_can_be_stopped() {
    let dir = tempfile::tempdir().unwrap();
    let progress = Progress::default();
    progress.cancel.store(true, Relaxed);
    assert_eq!(scan(dir.path(), &progress).unwrap_err().kind(), std::io::ErrorKind::Interrupted);
}

fn computer() -> (PathBuf, Places) {
    let root = PathBuf::from(if cfg!(windows) { "C:\\" } else { "/" });
    let home = root.join("Users/me");
    let places = Places {
        temporary: vec![home.join("AppData/Local/Temp")],
        caches: vec![home.join("Library/Caches")],
        app_data: vec![home.join("AppData/Local"), home.join("AppData/Roaming")],
        system: vec![root.join("Windows"), root.join("Program Files")],
        home,
    };
    (root, places)
}

#[test]
fn labels_match_what_a_careful_person_would_say() {
    let (root, places) = computer();
    let is = |path: &str| label(&root.join(path), &places).importance;
    for path in [
        "Users/me/AppData/Local/Temp",
        "Users/me/AppData/Local/Temp/setup/x.tmp",
        "Users/me/.npm/_cacache",
        "Users/me/AppData/Local/pip/cache",
        "Users/me/Library/Caches/com.app",
    ] {
        assert_eq!(is(path), Importance::SafeToClear, "{path}");
    }
    for path in [
        "Users/me/Documents",
        "Users/me/AppData/Local/Zed",
        "Users/me/AppData/Local/Temporary photos",
        "Users/me/.cargo",
        "Users/me/code/app/node_modules",
        "Users/me/Library/Caches",
    ] {
        assert_eq!(is(path), Importance::YourChoice, "{path}");
    }
    for path in [
        "",
        "Windows",
        "Windows/Temp",
        "Program Files/App",
        "pagefile.sys",
        "hiberfil.sys",
        "Users/me/AppData/Local/Temp/../../../Documents",
    ] {
        assert_eq!(is(path), Importance::Keep, "{path:?}");
    }
    assert_eq!(label(Path::new("Temp"), &places).importance, Importance::Keep);
}

#[test]
fn an_unknown_home_makes_nothing_safe() {
    let (root, _) = computer();
    let label = label(&root.join(".npm/_cacache"), &Places::default());
    assert_ne!(label.importance, Importance::SafeToClear);
}

#[test]
fn folders_that_hold_app_data_are_never_called_your_own_files() {
    let home = std::env::temp_dir().join("someone");
    let roots = [home.join("AppData").join("Local"), home.join("AppData").join("Roaming")];
    let places = Places { home: home.clone(), app_data: roots.to_vec(), ..Places::default() };

    // Removing one of these would break every app at once.
    for folder in [home.join("AppData"), roots[0].clone(), roots[1].clone()] {
        assert_eq!(label(&folder, &places).importance, Importance::Keep, "{folder:?}");
    }
    for folder in [roots[0].join("Some App"), home.join(".vscode"), home.join(".vscode").join("extensions")] {
        let label = label(&folder, &places);
        assert_eq!(label.importance, Importance::YourChoice, "{folder:?}");
        assert!(label.reason.contains("lose settings"), "{folder:?}: {}", label.reason);
    }
    assert_eq!(label(&home.join("Holiday"), &places).reason, "Your own files.");
}

#[test]
fn shared_parts_are_kept_and_apps_are_a_choice() {
    use kaiju_core::importance::label_app;
    for part in [
        "Microsoft Visual C++ 2022 Redistributable (x64)",
        "Microsoft Edge WebView2 Runtime",
        "Microsoft .NET SDK 9.0",
        "NVIDIA Graphics Driver 580.10",
    ] {
        assert_eq!(label_app(part).importance, Importance::Keep, "{part}");
    }
    for app in ["Paint.NET", "Firefox", "VLC media player"] {
        assert_eq!(label_app(app).importance, Importance::YourChoice, "{app}");
    }
}
