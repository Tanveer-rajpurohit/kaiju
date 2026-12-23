//! Which names are allowed, and what to call a second copy.

use std::ffi::OsString;
use std::path::{Path, PathBuf};

/// Says in plain words why a name cannot be used.
pub fn check(name: &str) -> Result<(), &'static str> {
    if name.trim().is_empty() {
        return Err("The name is empty.");
    }
    if name == "." || name == ".." {
        return Err("This name is reserved by the system.");
    }
    if name.contains(['/', '\0']) {
        return Err("A name cannot contain a slash.");
    }
    if name.len() > 255 {
        return Err("The name is too long.");
    }
    if cfg!(windows) {
        check_windows(name)?;
    }
    Ok(())
}

fn check_windows(name: &str) -> Result<(), &'static str> {
    if name.contains(['\\', ':', '*', '?', '"', '<', '>', '|']) || name.chars().any(|c| c < ' ') {
        return Err("Windows does not allow \\ : * ? \" < > | in a name.");
    }
    if name.ends_with(['.', ' ']) {
        return Err("Windows does not allow a name to end with a dot or a space.");
    }
    let stem = name.split('.').next().unwrap_or_default().trim_end().to_ascii_uppercase();
    let numbered = |prefix| {
        stem.strip_prefix(prefix)
            .is_some_and(|rest| rest.len() == 1 && rest != "0" && rest.parse::<u8>().is_ok())
    };
    if ["CON", "PRN", "AUX", "NUL"].contains(&stem.as_str()) || numbered("COM") || numbered("LPT") {
        return Err("Windows keeps this name for itself.");
    }
    Ok(())
}

/// `notes.txt` becomes `notes 2.txt`, then `notes 3.txt`. The caller must still place the
/// file without replacing, because another program can take the name in between.
pub fn next_free(wanted: &Path) -> PathBuf {
    numbered(wanted, "", 2)
}

/// `notes.txt` becomes `notes copy.txt`, then `notes copy 2.txt`.
pub fn duplicate(original: &Path) -> PathBuf {
    let first = with_suffix(original, " copy");
    if exists(&first) {
        numbered(original, " copy", 2)
    } else {
        first
    }
}

fn numbered(path: &Path, word: &str, from: u32) -> PathBuf {
    (from..).map(|n| with_suffix(path, &format!("{word} {n}"))).find(|p| !exists(p)).expect("a free number")
}

fn with_suffix(path: &Path, suffix: &str) -> PathBuf {
    // A folder called `app.v2` has no extension, only a dot in its name.
    let extension = if path.is_dir() { None } else { path.extension() };
    let stem = if extension.is_some() { path.file_stem() } else { path.file_name() };
    let mut name = OsString::from(stem.unwrap_or_default());
    name.push(suffix);
    if let Some(extension) = extension {
        name.push(".");
        name.push(extension);
    }
    path.with_file_name(name)
}

/// True for a broken link too, which `Path::exists` would miss.
pub fn exists(path: &Path) -> bool {
    path.symlink_metadata().is_ok()
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    #[test]
    fn ordinary_and_hindi_names_are_allowed() {
        for name in ["notes.txt", ".env", "दिल्ली की फ़ोटो.jpg", "COM10", "console"]
        {
            assert_eq!(check(name), Ok(()), "{name}");
        }
    }

    #[test]
    fn dangerous_names_are_refused() {
        for name in ["", "  ", ".", "..", "a/b", "../up", "a\0b"] {
            assert!(check(name).is_err(), "{name:?}");
        }
        for name in ["a\\b", "a:stream", "end.", "end ", "nul", "COM1.txt", "a?b"] {
            assert!(check_windows(name).is_err(), "{name:?}");
        }
    }

    #[test]
    fn copies_get_the_next_free_name() {
        let dir = tempfile::tempdir().unwrap();
        let at = |name: &str| dir.path().join(name);
        fs::write(at("a.txt"), "").unwrap();
        assert_eq!(duplicate(&at("a.txt")), at("a copy.txt"));
        fs::write(at("a copy.txt"), "").unwrap();
        assert_eq!(duplicate(&at("a.txt")), at("a copy 2.txt"));
        assert_eq!(next_free(&at("a.txt")), at("a 2.txt"));
        fs::create_dir(at("app.v2")).unwrap();
        assert_eq!(duplicate(&at("app.v2")), at("app.v2 copy"));
        assert_eq!(duplicate(&at(".env")), at(".env copy"));
    }
}
