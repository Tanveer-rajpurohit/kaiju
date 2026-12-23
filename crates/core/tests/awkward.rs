//! G7: names, links and paths that break simple file managers.
mod common;

use common::{contents, link_folder, FakeBin};
use kaiju_core::bin::{Bin, SystemBin};
use kaiju_core::listing::{Kind, Listing, Order};
use kaiju_core::ops::{self, OnClash, Step, Watch};
use std::path::Path;
use std::sync::atomic::AtomicBool;
use std::{fs, io};

struct AcrossDrives;
impl Watch for AcrossDrives {
    fn step(&self, step: Step, _: &Path) -> io::Result<()> {
        if step == Step::Rename {
            return Err(io::ErrorKind::CrossesDevices.into());
        }
        Ok(())
    }
}

fn kinds(folder: &Path) -> Vec<(String, Kind)> {
    let listing = Listing::read(folder, true, Order::default(), &AtomicBool::new(false)).unwrap();
    listing.entries().iter().map(|entry| (entry.name.clone(), entry.kind)).collect()
}

#[test]
fn paths_far_past_260_characters_work() {
    let dir = tempfile::tempdir().unwrap();
    let mut deep = dir.path().join("deep");
    for _ in 0..12 {
        deep.push("a folder with a fairly long name in it");
    }
    fs::create_dir_all(&deep).unwrap();
    assert!(deep.as_os_str().len() > 450);
    fs::write(deep.join("f.txt"), "x").unwrap();
    ops::rename(&deep.join("f.txt"), "g.txt").unwrap();
    ops::duplicate(&deep.join("g.txt"), &()).unwrap();
    assert_eq!(kinds(&deep).len(), 2);
    let to = dir.path().join("to");
    fs::create_dir(&to).unwrap();
    let original = contents(&dir.path().join("deep"));
    ops::move_into(&dir.path().join("deep"), &to, OnClash::Ask, &FakeBin::new(), &AcrossDrives).unwrap();
    assert_eq!(contents(&to.join("deep")), original);
}

#[test]
fn hindi_emoji_and_dot_names_work() {
    let dir = tempfile::tempdir().unwrap();
    let to = dir.path().join("to");
    fs::create_dir(&to).unwrap();
    for name in ["दिल्ली की फ़ोटो.txt", "👨‍👩‍👧 family.txt", ".env", "no extension"]
    {
        fs::write(dir.path().join(name), name).unwrap();
        ops::move_into(&dir.path().join(name), &to, OnClash::Ask, &FakeBin::new(), &AcrossDrives).unwrap();
        assert_eq!(fs::read_to_string(to.join(name)).unwrap(), name);
    }
}

#[test]
fn links_are_shown_as_links() {
    let dir = tempfile::tempdir().unwrap();
    let real = dir.path().join("real");
    fs::create_dir(&real).unwrap();
    link_folder(&real, &dir.path().join("link"));
    let gone = dir.path().join("gone");
    fs::create_dir(&gone).unwrap();
    link_folder(&gone, &dir.path().join("broken"));
    fs::remove_dir(&gone).unwrap();
    let expected = [("broken", Kind::BrokenLink), ("link", Kind::FolderLink), ("real", Kind::Folder)];
    assert_eq!(kinds(dir.path()), expected.map(|(name, kind)| (name.to_string(), kind)));
}

#[test]
fn copying_and_moving_never_follow_a_link() {
    let dir = tempfile::tempdir().unwrap();
    let (outside, item, to) = (dir.path().join("outside"), dir.path().join("item"), dir.path().join("to"));
    for folder in [&outside, &item, &to] {
        fs::create_dir(folder).unwrap();
    }
    fs::write(outside.join("precious"), "do not touch").unwrap();
    link_folder(&outside, &item.join("link"));
    let bin = FakeBin::new();

    ops::copy_into(&item, &to, OnClash::Ask, &bin, &()).unwrap();
    assert!(to.join("item/link").symlink_metadata().unwrap().is_symlink());
    assert_eq!(fs::read_to_string(to.join("item/link/precious")).unwrap(), "do not touch");

    fs::remove_dir_all(to.join("item")).unwrap();
    ops::move_into(&item, &to, OnClash::Ask, &bin, &AcrossDrives).unwrap();
    assert!(!item.exists());
    assert_eq!(fs::read_to_string(outside.join("precious")).unwrap(), "do not touch");
}

/// Uses the real bin of the computer running the test, and takes its own items out again.
#[test]
fn the_real_bin_takes_items_and_never_follows_a_link() {
    let dir = tempfile::tempdir().unwrap();
    let outside = dir.path().join("outside");
    fs::create_dir(&outside).unwrap();
    fs::write(outside.join("precious"), "do not touch").unwrap();
    let link = dir.path().join("kaiju-test-link");
    link_folder(&outside, &link);
    let file = dir.path().join("kaiju-test-दिल्ली.txt");
    fs::write(&file, "back again").unwrap();

    for path in [&link, &file] {
        let ticket = SystemBin.put(path).unwrap();
        assert!(path.symlink_metadata().is_err(), "{path:?} is still there");
        if cfg!(not(target_os = "macos")) {
            assert!(ticket.id().is_some(), "{path:?} cannot be found in the bin");
            SystemBin.restore(&ticket).unwrap();
            assert!(path.symlink_metadata().is_ok(), "{path:?} did not come back");
        }
    }
    assert_eq!(fs::read_to_string(outside.join("precious")).unwrap(), "do not touch");
}
