//! Facts about a code project, read from its files.
//!
//! Nothing here runs a program. `git` can start commands named in a folder's own config, so
//! opening an unknown folder must never call it. Every file read here may be hostile.

use serde::Serialize;
use std::collections::VecDeque;
use std::fs::{self, File};
use std::io::Read;
use std::path::{Component, Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering::Relaxed};
use std::time::UNIX_EPOCH;

#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize)]
pub struct Project {
    pub language: Option<&'static str>,
    /// The branch, or the short commit when no branch is checked out.
    pub branch: Option<String>,
    /// Files edited since they were last added to Git. New and staged files are not counted, because
    /// that needs Git's object store.
    /// `None` when there is no Git index that can be read.
    pub edited: Option<usize>,
    /// Milliseconds since 1970.
    pub last_used: Option<i64>,
}

/// The first match wins, so the more exact file comes first.
const MARKERS: &[(&str, &str)] = &[
    ("Cargo.toml", "Rust"),
    ("go.mod", "Go"),
    ("tsconfig.json", "TypeScript"),
    ("package.json", "JavaScript"),
    ("pyproject.toml", "Python"),
    ("requirements.txt", "Python"),
    ("setup.py", "Python"),
    ("build.gradle.kts", "Kotlin"),
    ("build.gradle", "Java"),
    ("pom.xml", "Java"),
    ("Package.swift", "Swift"),
    ("pubspec.yaml", "Dart"),
    ("composer.json", "PHP"),
    ("Gemfile", "Ruby"),
    ("mix.exs", "Elixir"),
    ("CMakeLists.txt", "C++"),
];

pub fn inspect(folder: &Path) -> Option<Project> {
    // Links are not followed, because one can lead to another computer.
    let is_file = |path: PathBuf| fs::symlink_metadata(path).is_ok_and(|about| about.is_file());
    let language = MARKERS.iter().find(|(file, _)| is_file(folder.join(file))).map(|(_, name)| *name);
    let git = git_folder(folder);
    if language.is_none() && git.is_none() {
        return None;
    }
    let modified = |path: &Path| {
        let time = fs::symlink_metadata(path).and_then(|about| about.modified()).ok()?;
        i64::try_from(time.duration_since(UNIX_EPOCH).ok()?.as_millis()).ok()
    };
    let touched = [Some(folder.to_path_buf()), git.as_ref().map(|git| git.join("index"))];
    Some(Project {
        language,
        branch: git.as_ref().and_then(|git| branch(git)),
        edited: git.as_ref().and_then(|git| edited(folder, &git.join("index"))),
        last_used: touched.iter().flatten().filter_map(|path| modified(path)).max(),
    })
}

/// Looks for projects below `root`, nearest first. It does not look inside a project, in
/// hidden folders, or deeper than people keep their projects.
pub fn find(root: &Path, cancel: &AtomicBool, mut on_found: impl FnMut(PathBuf, Project)) {
    const DEEPEST: usize = 5;
    const SKIPPED: &[&str] = &[
        "node_modules",
        "Windows",
        "Program Files",
        "Program Files (x86)",
        "ProgramData",
        "Library",
        "System",
    ];
    let mut waiting = VecDeque::from([(root.to_path_buf(), 0)]);
    while let Some((folder, depth)) = waiting.pop_front() {
        if cancel.load(Relaxed) {
            return;
        }
        if depth > 0 {
            if let Some(project) = inspect(&folder) {
                on_found(folder, project);
                continue;
            }
        }
        if depth == DEEPEST {
            continue;
        }
        let Ok(items) = fs::read_dir(&folder) else { continue };
        for item in items.flatten() {
            let name = item.file_name();
            let name = name.to_string_lossy();
            let real_folder = item.file_type().is_ok_and(|kind| kind.is_dir());
            if real_folder
                && !name.starts_with(['.', '$'])
                && !SKIPPED.iter().any(|skip| name.eq_ignore_ascii_case(skip))
            {
                waiting.push_back((item.path(), depth + 1));
            }
        }
    }
}

/// Reads a small file, and refuses anything that is not a plain file.
fn read_small(path: &Path, limit: u64) -> Option<Vec<u8>> {
    let about = fs::symlink_metadata(path).ok()?;
    if !about.is_file() || about.len() > limit {
        return None;
    }
    let mut bytes = Vec::new();
    File::open(path).ok()?.take(limit).read_to_end(&mut bytes).ok()?;
    Some(bytes)
}

/// The `.git` folder, or the one a worktree's `.git` file points to.
fn git_folder(folder: &Path) -> Option<PathBuf> {
    let git = folder.join(".git");
    if fs::symlink_metadata(&git).ok()?.is_dir() {
        return Some(git);
    }
    let text = String::from_utf8(read_small(&git, 4096)?).ok()?;
    let target = text.strip_prefix("gitdir:")?.trim();
    // A path on another computer would make Windows send that computer the user's sign-in.
    // Windows also reads `/\` as the start of one.
    if target.replace('/', r"\").starts_with(r"\\") {
        return None;
    }
    let target = folder.join(target);
    target.is_dir().then_some(target)
}

fn branch(git: &Path) -> Option<String> {
    let head = String::from_utf8(read_small(&git.join("HEAD"), 4096)?).ok()?;
    let head = head.trim();
    let name = match head.strip_prefix("ref:") {
        Some(name) => name.trim().trim_start_matches("refs/heads/"),
        None if head.len() >= 40 && head.bytes().all(|byte| byte.is_ascii_hexdigit()) => &head[..7],
        None => return None,
    };
    let clean: String = name.chars().filter(|letter| !letter.is_control()).take(200).collect();
    (!clean.is_empty()).then_some(clean)
}

/// Compares size and time with Git's own notes, which is the first step `git status` takes.
fn edited(folder: &Path, index: &Path) -> Option<usize> {
    let notes = entries(&read_small(index, 64 * 1024 * 1024)?)?;
    let differs = |note: &&Note| match fs::symlink_metadata(folder.join(&note.path)) {
        Ok(about) => {
            let seconds = about.modified().ok().and_then(|time| time.duration_since(UNIX_EPOCH).ok());
            // Git keeps only the low 32 bits of both.
            about.len() as u32 != note.size
                || seconds.is_some_and(|time| time.as_secs() as u32 != note.seconds)
        }
        Err(_) => true,
    };
    Some(notes.iter().filter(differs).count())
}

struct Note {
    path: PathBuf,
    size: u32,
    seconds: u32,
}

/// Reads Git's index, versions 2 to 4. `None` for anything unexpected.
fn entries(bytes: &[u8]) -> Option<Vec<Note>> {
    const FIXED: usize = 62;
    const MOST: u32 = 500_000;
    let number = |at: usize| Some(u32::from_be_bytes(bytes.get(at..at + 4)?.try_into().ok()?));
    if bytes.get(..4)? != b"DIRC" {
        return None;
    }
    let (version, count) = (number(4)?, number(8)?);
    if !(2..=4).contains(&version) || count > MOST {
        return None;
    }
    let mut notes = Vec::new();
    let mut name: Vec<u8> = Vec::new();
    let mut at = 12;
    for _ in 0..count {
        let start = at;
        let mode = number(start + 24)?;
        let flags = u16::from_be_bytes(bytes.get(start + 60..start + 62)?.try_into().ok()?);
        at = start + FIXED;
        let mut skipped = flags & 0x8000 != 0;
        if version >= 3 && flags & 0x4000 != 0 {
            skipped |= bytes.get(at)? & 0x40 != 0;
            at += 2;
        }
        if version == 4 {
            // Each name says how much of the one before it to drop.
            let mut byte = *bytes.get(at)?;
            let mut drop = usize::from(byte & 0x7f);
            while byte & 0x80 != 0 {
                at += 1;
                byte = *bytes.get(at)?;
                drop = drop.checked_add(1)?.checked_mul(128)? | usize::from(byte & 0x7f);
            }
            at += 1;
            name.truncate(name.len().checked_sub(drop)?);
        } else {
            name.clear();
        }
        let length = bytes.get(at..)?.iter().position(|byte| *byte == 0)?;
        name.extend_from_slice(&bytes[at..at + length]);
        at += length;
        at = if version == 4 { at + 1 } else { start + (at - start + 8) / 8 * 8 };

        let path = PathBuf::from(String::from_utf8_lossy(&name).into_owned());
        // Never look outside the project, whatever the index says.
        if name.is_empty() || !path.components().all(|part| matches!(part, Component::Normal(_))) {
            return None;
        }
        match mode & 0o170000 {
            0o100000 | 0o120000 if !skipped => {
                notes.push(Note { path, size: number(start + 36)?, seconds: number(start + 8)? });
            }
            // Skipped files, submodules and folders of a sparse checkout.
            0o100000 | 0o120000 | 0o160000 | 0o040000 => {}
            _ => return None,
        }
    }
    Some(notes)
}
