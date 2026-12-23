//! G12: facts about a project, without running anything from it.
use kaiju_core::projects::{find, inspect, Project};
use std::fs;
use std::path::Path;
use std::process::Command;
use std::sync::atomic::AtomicBool;

fn git(folder: &Path, words: &[&str]) {
    let run = Command::new("git")
        .args(["-c", "user.name=Test", "-c", "user.email=test@example.com", "-c", "core.autocrlf=false"])
        .args(words)
        .current_dir(folder)
        .output()
        .unwrap();
    assert!(run.status.success(), "{words:?}: {}", String::from_utf8_lossy(&run.stderr));
}

fn repo(folder: &Path) {
    fs::create_dir_all(folder.join("src")).unwrap();
    fs::write(folder.join("Cargo.toml"), "[package]").unwrap();
    fs::write(folder.join("src/main.rs"), "fn main() {}").unwrap();
    fs::write(folder.join("src/other.rs"), "// other").unwrap();
    git(folder, &["init", "-q", "-b", "feature/space"]);
    git(folder, &["add", "."]);
    git(folder, &["commit", "-q", "-m", "first"]);
}

#[test]
fn reads_language_branch_and_edited_files() {
    let dir = tempfile::tempdir().unwrap();
    repo(dir.path());
    let clean = inspect(dir.path()).unwrap();
    assert_eq!((clean.language, clean.branch.as_deref()), (Some("Rust"), Some("feature/space")));
    assert_eq!(clean.edited, Some(0));
    assert!(clean.last_used.is_some());

    fs::write(dir.path().join("src/main.rs"), "fn main() { changed() }").unwrap();
    fs::remove_file(dir.path().join("src/other.rs")).unwrap();
    assert_eq!(inspect(dir.path()).unwrap().edited, Some(2));
}

#[test]
fn reads_the_compressed_index_and_a_separate_worktree() {
    let dir = tempfile::tempdir().unwrap();
    let main = dir.path().join("main");
    repo(&main);
    git(&main, &["update-index", "--index-version", "4"]);
    assert_eq!(inspect(&main).unwrap().edited, Some(0));
    git(&main, &["worktree", "add", "-q", "-b", "side", "../side"]);
    let side = inspect(&dir.path().join("side")).unwrap();
    assert_eq!((side.branch.as_deref(), side.edited), (Some("side"), Some(0)));
}

#[test]
fn a_hostile_git_folder_runs_nothing_and_cannot_point_outside() {
    let dir = tempfile::tempdir().unwrap();
    let at = dir.path().join("bad");
    repo(&at);
    let proof = dir.path().join("it-ran");
    // `git status` itself would start this command.
    let config =
        format!("[core]\n\tfsmonitor = \"echo x > '{}'\"\n", proof.display().to_string().replace('\\', "/"));
    fs::write(at.join(".git/config"), config).unwrap();
    assert!(inspect(&at).is_some());
    assert!(!proof.exists());

    let index = fs::read(at.join(".git/index")).unwrap();
    for (what, bytes) in [
        ("cut short", index[..index.len() / 2].to_vec()),
        ("huge count", [b"DIRC\0\0\0\x02\xff\xff\xff\xff".as_slice(), &index[12..]].concat()),
        ("empty", vec![]),
        ("path outside", replace(&index, b"Cargo.toml", b"../../toml")),
    ] {
        fs::write(at.join(".git/index"), bytes).unwrap();
        assert_eq!(inspect(&at).unwrap().edited, None, "{what}");
    }

    let remote = dir.path().join("remote");
    fs::create_dir(&remote).unwrap();
    for start in ["//", r"\\", r"/\", r"\/"] {
        fs::write(remote.join(".git"), format!("gitdir: {start}example.invalid/share")).unwrap();
        assert_eq!(inspect(&remote), None, "{start}");
    }
}

fn replace(bytes: &[u8], from: &[u8], to: &[u8]) -> Vec<u8> {
    let at = bytes.windows(from.len()).position(|part| part == from).unwrap();
    [&bytes[..at], to, &bytes[at + from.len()..]].concat()
}

#[test]
fn finds_projects_but_not_the_ones_inside_them() {
    let dir = tempfile::tempdir().unwrap();
    for file in [
        "code/web/package.json",
        "code/web/inner/package.json",
        "code/api/go.mod",
        "node_modules/x/package.json",
        "notes/a.txt",
    ] {
        let file = dir.path().join(file);
        fs::create_dir_all(file.parent().unwrap()).unwrap();
        fs::write(file, "").unwrap();
    }
    let mut found: Vec<(String, Project)> = vec![];
    find(dir.path(), &AtomicBool::new(false), |path, project| {
        found.push((path.file_name().unwrap().to_string_lossy().into_owned(), project));
    });
    found.sort_by(|a, b| a.0.cmp(&b.0));
    let names: Vec<_> =
        found.iter().map(|(name, project)| (name.as_str(), project.language.unwrap())).collect();
    assert_eq!(names, [("api", "Go"), ("web", "JavaScript")]);
}
