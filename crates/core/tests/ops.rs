//! G5: what each file action does.
mod common;

use common::{contents, sample, FakeBin, NoBin};
use kaiju_core::ops::{self, Done, OnClash, Problem, ProblemKind};
use std::fs;
use std::path::{Path, PathBuf};

struct Place {
    _dir: tempfile::TempDir,
    a: PathBuf,
    b: PathBuf,
    bin: FakeBin,
}

fn place() -> Place {
    let dir = tempfile::tempdir().unwrap();
    let (a, b) = (dir.path().join("a"), dir.path().join("b"));
    fs::create_dir(&a).unwrap();
    fs::create_dir(&b).unwrap();
    Place { _dir: dir, a, b, bin: FakeBin::new() }
}

fn read(path: &Path) -> String {
    fs::read_to_string(path).unwrap()
}

#[test]
fn a_new_folder_never_reuses_a_name() {
    let p = place();
    assert_eq!(ops::new_folder(&p.a, "x").unwrap(), Done::Created(p.a.join("x")));
    assert_eq!(ops::new_folder(&p.a, "x").unwrap_err().kind(), ProblemKind::Clash);
    assert_eq!(ops::new_folder(&p.a, "../x").unwrap_err().kind(), ProblemKind::Refused);
}

#[test]
fn rename_never_replaces() {
    let p = place();
    fs::write(p.a.join("one"), "1").unwrap();
    fs::write(p.a.join("two"), "2").unwrap();
    assert!(matches!(ops::rename(&p.a.join("one"), "two"), Err(Problem::Clash(_))));
    assert_eq!((read(&p.a.join("one")), read(&p.a.join("two"))), ("1".into(), "2".into()));
    ops::rename(&p.a.join("one"), "three").unwrap();
    assert_eq!(read(&p.a.join("three")), "1");
}

#[test]
fn rename_can_change_only_the_case() {
    let p = place();
    fs::write(p.a.join("notes"), "1").unwrap();
    ops::rename(&p.a.join("notes"), "Notes").unwrap();
    let name = fs::read_dir(&p.a).unwrap().next().unwrap().unwrap().file_name();
    assert_eq!(name, "Notes");
}

#[test]
fn renaming_a_folder_never_replaces_an_empty_one() {
    let p = place();
    assert!(matches!(ops::rename(&p.a, "b"), Err(Problem::Clash(_))));
    assert!(p.a.exists() && p.b.exists());
}

#[test]
fn copy_keeps_everything_including_dates() {
    let p = place();
    sample(&p.a);
    let done = ops::copy_into(&p.a, &p.b, OnClash::Ask, &p.bin, &()).unwrap();
    let to = p.b.join("a");
    assert_eq!(done, [Done::Copied { to: to.clone() }]);
    assert_eq!(contents(&to), contents(&p.a));
    assert!(to.join("empty").is_dir());
    for file in ["readme.md", "src"] {
        let modified = |root: &Path| root.join(file).metadata().unwrap().modified().unwrap();
        assert_eq!(modified(&to), modified(&p.a), "{file}");
    }
}

#[test]
fn a_read_only_file_can_be_copied() {
    let p = place();
    let file = p.a.join("locked.txt");
    fs::write(&file, "x").unwrap();
    let mut permissions = file.metadata().unwrap().permissions();
    permissions.set_readonly(true);
    fs::set_permissions(&file, permissions).unwrap();
    ops::copy_into(&file, &p.b, OnClash::Ask, &p.bin, &()).unwrap();
    assert!(p.b.join("locked.txt").metadata().unwrap().permissions().readonly());
}

#[test]
fn a_clash_asks_and_changes_nothing() {
    let p = place();
    fs::write(p.a.join("f"), "new").unwrap();
    fs::write(p.b.join("f"), "old").unwrap();
    for result in [
        ops::copy_into(&p.a.join("f"), &p.b, OnClash::Ask, &p.bin, &()),
        ops::move_into(&p.a.join("f"), &p.b, OnClash::Ask, &p.bin, &()),
    ] {
        assert!(matches!(result, Err(Problem::Clash(path)) if path == p.b.join("f")));
    }
    assert_eq!((read(&p.a.join("f")), read(&p.b.join("f"))), ("new".into(), "old".into()));
}

#[test]
fn keep_both_picks_a_free_name() {
    let p = place();
    fs::write(p.a.join("f.txt"), "new").unwrap();
    fs::write(p.b.join("f.txt"), "old").unwrap();
    ops::move_into(&p.a.join("f.txt"), &p.b, OnClash::KeepBoth, &p.bin, &()).unwrap();
    assert_eq!((read(&p.b.join("f.txt")), read(&p.b.join("f 2.txt"))), ("old".into(), "new".into()));
}

#[test]
fn replace_bins_the_old_one_and_undo_brings_it_back() {
    let p = place();
    fs::write(p.a.join("f"), "new").unwrap();
    fs::write(p.b.join("f"), "old").unwrap();
    let done = ops::move_into(&p.a.join("f"), &p.b, OnClash::Replace, &p.bin, &()).unwrap();
    assert_eq!((read(&p.b.join("f")), p.bin.count()), ("new".into(), 1));
    for step in done.iter().rev() {
        ops::undo(step, &p.bin, &()).unwrap();
    }
    assert_eq!((read(&p.a.join("f")), read(&p.b.join("f"))), ("new".into(), "old".into()));
}

#[test]
fn replace_stops_when_there_is_no_bin() {
    let p = place();
    fs::write(p.a.join("f"), "new").unwrap();
    fs::write(p.b.join("f"), "old").unwrap();
    assert!(ops::move_into(&p.a.join("f"), &p.b, OnClash::Replace, &NoBin, &()).is_err());
    assert_eq!((read(&p.a.join("f")), read(&p.b.join("f"))), ("new".into(), "old".into()));
}

#[test]
fn delete_never_falls_back_to_deleting_for_good() {
    let p = place();
    fs::write(p.a.join("f"), "keep me").unwrap();
    assert!(ops::delete(&p.a.join("f"), &NoBin).is_err());
    assert_eq!(read(&p.a.join("f")), "keep me");
    let root = p.a.ancestors().last().unwrap();
    assert_eq!(ops::delete(root, &p.bin).unwrap_err().kind(), ProblemKind::Refused);
}

#[test]
fn a_folder_cannot_go_inside_itself() {
    let p = place();
    fs::create_dir(p.a.join("inner")).unwrap();
    for folder in [p.a.clone(), p.a.join("inner")] {
        assert!(matches!(ops::copy_into(&p.a, &folder, OnClash::Ask, &p.bin, &()), Err(Problem::Refused(_))));
        assert!(matches!(ops::move_into(&p.a, &folder, OnClash::Ask, &p.bin, &()), Err(Problem::Refused(_))));
    }
}

#[test]
fn copying_or_moving_to_the_same_place_is_safe() {
    let p = place();
    fs::write(p.a.join("f.txt"), "x").unwrap();
    assert!(ops::move_into(&p.a.join("f.txt"), &p.a, OnClash::Replace, &p.bin, &()).unwrap().is_empty());
    ops::copy_into(&p.a.join("f.txt"), &p.a, OnClash::Replace, &p.bin, &()).unwrap();
    assert_eq!((read(&p.a.join("f.txt")), read(&p.a.join("f copy.txt"))), ("x".into(), "x".into()));
    assert_eq!(p.bin.count(), 0);
}

#[test]
fn undo_reverses_each_action_without_replacing() {
    let p = place();
    fs::write(p.a.join("f"), "1").unwrap();
    let moved = ops::move_into(&p.a.join("f"), &p.b, OnClash::Ask, &p.bin, &()).unwrap();
    fs::write(p.a.join("f"), "someone else").unwrap();
    assert!(matches!(ops::undo(&moved[0], &p.bin, &()), Err(Problem::Clash(_))));
    fs::remove_file(p.a.join("f")).unwrap();
    ops::undo(&moved[0], &p.bin, &()).unwrap();
    assert_eq!(read(&p.a.join("f")), "1");

    let binned = ops::delete(&p.a.join("f"), &p.bin).unwrap();
    assert!(!p.a.join("f").exists());
    ops::undo(&binned, &p.bin, &()).unwrap();
    assert_eq!(read(&p.a.join("f")), "1");

    let copied = ops::duplicate(&p.a.join("f"), &()).unwrap();
    ops::undo(&copied, &p.bin, &()).unwrap();
    assert_eq!(contents(&p.a).len(), 1);
}
