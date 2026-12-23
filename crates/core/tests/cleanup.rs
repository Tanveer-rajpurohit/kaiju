//! G11: only safe things can be cleared, whatever the window asks for.
mod common;

use common::{contents, link_folder, FakeBin, NoBin};
use kaiju_core::cleanup::clear;
use kaiju_core::importance::Places;
use kaiju_core::ops::{undo, Problem};
use std::fs;
use std::path::PathBuf;
use std::time::{Duration, SystemTime};

struct Computer {
    _dir: tempfile::TempDir,
    temp: PathBuf,
    documents: PathBuf,
    places: Places,
}

fn computer() -> Computer {
    let dir = tempfile::tempdir().unwrap();
    // The real path, as macOS keeps its temporary folder behind a link.
    let home = dir.path().canonicalize().unwrap();
    let home = PathBuf::from(home.to_str().unwrap().trim_start_matches(r"\\?\"));
    let (temp, documents) = (home.join("Temp"), home.join("Documents"));
    fs::create_dir(&temp).unwrap();
    fs::create_dir(&documents).unwrap();
    fs::write(documents.join("thesis.txt"), "years of work").unwrap();
    let places = Places { temporary: vec![temp.clone()], home, ..Places::default() };
    Computer { _dir: dir, temp, documents, places }
}

fn in_two_days() -> SystemTime {
    SystemTime::now() + Duration::from_secs(2 * 24 * 60 * 60)
}

#[test]
fn clears_the_contents_into_the_bin_and_can_undo() {
    let pc = computer();
    fs::create_dir(pc.temp.join("old")).unwrap();
    fs::write(pc.temp.join("old/a"), "1").unwrap();
    fs::write(pc.temp.join("b"), "2").unwrap();
    let before = contents(&pc.temp);
    let bin = FakeBin::new();
    let cleared = clear(&pc.temp, &pc.places, &bin, in_two_days()).unwrap();
    assert_eq!((cleared.done.len(), cleared.kept.len(), bin.count()), (2, 0, 2));
    assert!(pc.temp.is_dir() && contents(&pc.temp).is_empty());
    cleared.done.iter().for_each(|done| undo(done, &bin, &()).unwrap());
    assert_eq!(contents(&pc.temp), before);
}

#[test]
fn leaves_recent_files_alone() {
    let pc = computer();
    fs::write(pc.temp.join("in use"), "").unwrap();
    let cleared = clear(&pc.temp, &pc.places, &FakeBin::new(), SystemTime::now()).unwrap();
    assert_eq!((cleared.done.len(), cleared.kept.len()), (0, 1));
}

#[test]
fn refuses_everything_that_is_not_marked_safe() {
    let pc = computer();
    for path in [&pc.documents, &pc.places.home, &pc.temp.join("../Documents")] {
        let result = clear(path, &pc.places, &FakeBin::new(), in_two_days());
        assert!(matches!(result, Err(Problem::Refused(_))), "{path:?}");
    }
    assert_eq!(contents(&pc.documents).len(), 1);
}

#[test]
fn a_link_in_a_safe_folder_cannot_redirect_it() {
    let pc = computer();
    let trap = pc.temp.join("trap");
    link_folder(&pc.documents, &trap);
    assert!(matches!(clear(&trap, &pc.places, &FakeBin::new(), in_two_days()), Err(Problem::Refused(_))));
    // Clearing the folder around it removes the link and not what it leads to.
    clear(&pc.temp, &pc.places, &FakeBin::new(), in_two_days()).unwrap();
    assert_eq!(fs::read_to_string(pc.documents.join("thesis.txt")).unwrap(), "years of work");
}

#[test]
fn without_a_bin_everything_stays() {
    let pc = computer();
    fs::write(pc.temp.join("a"), "1").unwrap();
    let cleared = clear(&pc.temp, &pc.places, &NoBin, in_two_days()).unwrap();
    assert_eq!((cleared.done.len(), cleared.kept.len()), (0, 1));
    assert!(pc.temp.join("a").exists());
}
