//! G9: searching by name.
mod common;

use common::link_folder;
use kaiju_core::listing::Row;
use kaiju_core::search::{by_name, Summary};
use std::fs;
use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering::Relaxed};

fn search(root: &Path, words: &str, hidden: bool, limit: usize) -> (Vec<String>, Summary) {
    let mut rows: Vec<Row> = Vec::new();
    let summary =
        by_name(root, words, hidden, limit, &AtomicBool::new(false), |batch| rows.extend(batch)).unwrap();
    assert_eq!(rows.len(), summary.found);
    (rows.into_iter().map(|row| row.name).collect(), summary)
}

fn tree() -> tempfile::TempDir {
    let dir = tempfile::tempdir().unwrap();
    fs::create_dir_all(dir.path().join("work/2026")).unwrap();
    fs::create_dir(dir.path().join(".cache")).unwrap();
    for file in ["Report.pdf", "work/2026/final report v2.pdf", "work/notes.txt", ".cache/report.tmp"] {
        fs::write(dir.path().join(file), "").unwrap();
    }
    dir
}

#[test]
fn finds_names_in_all_folders_nearest_first() {
    let dir = tree();
    assert_eq!(search(dir.path(), "REPORT", false, 100).0, ["Report.pdf", "final report v2.pdf"]);
    assert_eq!(search(dir.path(), "v2 final", false, 100).0, ["final report v2.pdf"]);
    assert_eq!(search(dir.path(), "2026", false, 100).0, ["2026"]);
}

#[test]
fn hidden_folders_are_searched_only_when_asked() {
    let dir = tree();
    assert_eq!(search(dir.path(), "tmp", false, 100).0.len(), 0);
    assert_eq!(search(dir.path(), "tmp", true, 100).0, ["report.tmp"]);
}

#[test]
fn an_empty_search_finds_nothing_instead_of_everything() {
    assert_eq!(search(tree().path(), "  ", true, 100).1, Summary::default());
}

#[test]
fn stops_at_the_limit_and_says_so() {
    let (names, summary) = search(tree().path(), "report", false, 1);
    assert_eq!((names.len(), summary.limited), (1, true));
    assert!(!search(tree().path(), "report", false, 2).1.limited);
}

#[test]
fn a_link_that_points_back_up_does_not_trap_it() {
    let dir = tree();
    link_folder(dir.path(), &dir.path().join("work/loop"));
    assert_eq!(search(dir.path(), "notes", false, 100).0, ["notes.txt"]);
}

#[test]
fn stops_when_cancelled() {
    let dir = tempfile::tempdir().unwrap();
    for n in 0..2_000 {
        fs::write(dir.path().join(format!("f{n}")), "").unwrap();
    }
    let cancel = AtomicBool::new(false);
    let mut batches = 0;
    let summary = by_name(dir.path(), "f", false, 10_000, &cancel, |_| {
        batches += 1;
        cancel.store(true, Relaxed);
    })
    .unwrap();
    assert!(summary.cancelled && summary.found < 2_000);
    assert_eq!(batches, 1);
}

#[test]
fn a_missing_folder_is_an_error() {
    let dir = tempfile::tempdir().unwrap();
    assert!(by_name(&dir.path().join("gone"), "a", false, 10, &AtomicBool::new(false), |_| {}).is_err());
}
