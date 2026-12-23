//! G6: whatever goes wrong during a move, every file is complete in at least one place.
mod common;

use common::{contents, sample, FakeBin};
use kaiju_core::ops::{self, OnClash, ProblemKind, Step, Watch, PART_PREFIX};
use std::collections::BTreeMap;
use std::fs;
use std::io::{self, ErrorKind};
use std::path::Path;
use std::process::Command;
use std::sync::atomic::{AtomicUsize, Ordering};

/// Makes the move act as if it crossed drives, then does `at_step` at one exact step.
struct Trouble<F> {
    seen: AtomicUsize,
    step: usize,
    act: F,
}

impl<F> Trouble<F> {
    fn new(step: usize, act: F) -> Self {
        Trouble { seen: AtomicUsize::new(0), step, act }
    }
}

impl<F: Fn(&Path) -> io::Result<()> + Sync> Watch for Trouble<F> {
    fn step(&self, step: Step, path: &Path) -> io::Result<()> {
        if step == Step::Rename {
            return Err(ErrorKind::CrossesDevices.into());
        }
        if self.seen.fetch_add(1, Ordering::Relaxed) == self.step {
            return (self.act)(path);
        }
        Ok(())
    }
}

fn setup(root: &Path) -> BTreeMap<String, Vec<u8>> {
    fs::create_dir(root.join("from")).unwrap();
    fs::create_dir(root.join("to")).unwrap();
    sample(&root.join("from"));
    contents(&root.join("from"))
}

fn move_with(root: &Path, watch: &dyn Watch) -> Result<(), ops::Problem> {
    ops::move_into(&root.join("from"), &root.join("to"), OnClash::Ask, &FakeBin::new(), watch).map(drop)
}

fn steps() -> usize {
    let dir = tempfile::tempdir().unwrap();
    setup(dir.path());
    let watch = Trouble::new(usize::MAX, |_: &Path| Ok(()));
    move_with(dir.path(), &watch).unwrap();
    watch.seen.into_inner()
}

/// Byte for byte: each original is whole at its old or new name, and a file under its new
/// name is never a partial one.
fn nothing_lost(root: &Path, original: &BTreeMap<String, Vec<u8>>, when: &str) {
    let (old, new) = (contents(&root.join("from")), contents(&root.join("to/from")));
    for (name, bytes) in original {
        assert!(old.get(name) == Some(bytes) || new.get(name) == Some(bytes), "{name} lost, {when}");
        assert!(new.get(name).is_none_or(|found| found == bytes), "{name} is damaged, {when}");
    }
}

#[test]
fn a_move_across_drives_moves_everything() {
    let dir = tempfile::tempdir().unwrap();
    let original = setup(dir.path());
    move_with(dir.path(), &Trouble::new(usize::MAX, |_: &Path| Ok(()))).unwrap();
    assert_eq!(contents(&dir.path().join("to/from")), original);
    assert!(!dir.path().join("from").exists());
}

/// Nothing simulated: `KAIJU_OTHER_DRIVE=D:\\some\\folder cargo test -- --ignored two_real_drives`.
#[test]
#[ignore = "needs a second drive"]
fn a_move_between_two_real_drives() {
    let here = tempfile::tempdir().unwrap();
    let there = tempfile::tempdir_in(std::env::var("KAIJU_OTHER_DRIVE").unwrap()).unwrap();
    let original = setup(here.path());
    let from = here.path().join("from");
    let direct = fs::rename(&from, there.path().join("probe")).unwrap_err();
    assert_eq!(direct.kind(), ErrorKind::CrossesDevices, "both folders are on the same drive");
    let done = ops::move_into(&from, there.path(), OnClash::Ask, &FakeBin::new(), &()).unwrap();
    assert_eq!(contents(&there.path().join("from")), original);
    assert!(!from.exists());
    ops::undo(&done[0], &FakeBin::new(), &()).unwrap();
    assert_eq!(contents(&from), original);
}

#[test]
fn a_full_disk_at_any_step_loses_nothing() {
    let steps = steps();
    assert!(steps > 15, "only {steps} steps, so the test would prove little");
    for step in 0..steps {
        let dir = tempfile::tempdir().unwrap();
        let original = setup(dir.path());
        let problem =
            move_with(dir.path(), &Trouble::new(step, |_: &Path| Err(ErrorKind::StorageFull.into())))
                .unwrap_err();
        assert_eq!(problem.kind(), ProblemKind::Full);
        nothing_lost(dir.path(), &original, &format!("disk full at step {step}"));
        for item in fs::read_dir(dir.path().join("to")).unwrap() {
            let name = item.unwrap().file_name();
            assert!(!name.to_str().unwrap().starts_with(PART_PREFIX), "leftovers at step {step}");
        }
    }
}

/// Runs in a child process that kills itself, so no cleanup code gets a chance to run.
#[test]
#[ignore = "started by the test below"]
fn killed_child() {
    let root = std::env::var("KAIJU_KILL_ROOT").unwrap();
    let step = std::env::var("KAIJU_KILL_STEP").unwrap().parse().unwrap();
    let _ = move_with(Path::new(&root), &Trouble::new(step, |_: &Path| std::process::abort()));
    panic!("the child was meant to die");
}

#[test]
fn a_killed_process_at_any_step_loses_nothing() {
    let next = AtomicUsize::new(0);
    let steps = steps();
    std::thread::scope(|scope| {
        for _ in 0..4 {
            scope.spawn(|| loop {
                let step = next.fetch_add(1, Ordering::Relaxed);
                if step >= steps {
                    break;
                }
                let dir = tempfile::tempdir().unwrap();
                let original = setup(dir.path());
                let child = Command::new(std::env::current_exe().unwrap())
                    .args(["--exact", "killed_child", "--ignored"])
                    .env("KAIJU_KILL_ROOT", dir.path())
                    .env("KAIJU_KILL_STEP", step.to_string())
                    .output()
                    .unwrap();
                let text = String::from_utf8_lossy(&child.stdout).into_owned();
                assert!(!child.status.success() && !text.contains("meant to die"), "step {step}: {text}");
                nothing_lost(dir.path(), &original, &format!("killed at step {step}"));
            });
        }
    });
}

#[test]
fn cancel_leaves_the_original_and_no_leftovers() {
    let dir = tempfile::tempdir().unwrap();
    let original = setup(dir.path());
    let problem =
        move_with(dir.path(), &Trouble::new(3, |_: &Path| Err(ErrorKind::Interrupted.into()))).unwrap_err();
    assert_eq!(problem.kind(), ProblemKind::Cancelled);
    assert_eq!(contents(&dir.path().join("from")), original);
    assert_eq!(fs::read_dir(dir.path().join("to")).unwrap().count(), 0);
}

#[test]
fn a_file_added_during_the_move_survives() {
    let steps = steps();
    for step in [0, steps / 2, steps - 1] {
        let dir = tempfile::tempdir().unwrap();
        let original = setup(dir.path());
        let late = dir.path().join("from/late.txt");
        let _ = move_with(
            dir.path(),
            &Trouble::new(step, |_: &Path| {
                fs::write(&late, "late")?;
                Ok(())
            }),
        );
        nothing_lost(dir.path(), &original, "a file was added");
        let moved = dir.path().join("to/from/late.txt");
        assert!(late.exists() || moved.exists(), "the late file was lost at step {step}");
    }
}

#[test]
fn a_file_edited_during_the_move_keeps_the_edit() {
    for step in 0..steps() {
        let dir = tempfile::tempdir().unwrap();
        setup(dir.path());
        let file = dir.path().join("from/src/big.bin");
        let edited = AtomicUsize::new(0);
        let _ = move_with(
            dir.path(),
            &Trouble::new(step, |_: &Path| {
                // Gone already means it was moved whole before the edit.
                if file.exists() && fs::write(&file, "edited").is_ok() {
                    edited.store(1, Ordering::Relaxed);
                }
                Ok(())
            }),
        );
        if edited.into_inner() == 1 {
            let read = |path: &str| fs::read(dir.path().join(path)).unwrap_or_default();
            let kept = read("from/src/big.bin") == b"edited" || read("to/from/src/big.bin") == b"edited";
            assert!(kept, "the edit was lost at step {step}");
        }
    }
}

#[cfg(windows)]
#[test]
fn a_file_in_use_is_reported_and_nothing_is_lost() {
    use std::os::windows::fs::OpenOptionsExt;
    for across_drives in [false, true] {
        let dir = tempfile::tempdir().unwrap();
        let original = setup(dir.path());
        let open = fs::OpenOptions::new()
            .read(true)
            .share_mode(0)
            .open(dir.path().join("from/src/big.bin"))
            .unwrap();
        let problem = if across_drives {
            move_with(dir.path(), &Trouble::new(usize::MAX, |_: &Path| Ok(())))
        } else {
            move_with(dir.path(), &())
        }
        .unwrap_err();
        assert!(matches!(problem.kind(), ProblemKind::InUse | ProblemKind::NoPermission), "{problem}");
        // Windows names no file when it refuses to rename a folder, but a copy knows which one it was.
        assert!(!across_drives || problem.to_string().contains("big.bin"), "{problem}");
        drop(open);
        assert_eq!(contents(&dir.path().join("from")), original);
    }
}
