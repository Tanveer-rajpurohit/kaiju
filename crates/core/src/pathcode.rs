//! Paths as text the window can hold and send back without losing anything.
//!
//! Linux names can hold bytes that are not valid text, and Windows names can hold broken
//! UTF-16. Showing them with replacement characters is fine, but acting on that text would
//! hit the wrong file. Such paths travel as hex after a NUL, which no real path can contain.

use std::ffi::{OsStr, OsString};
use std::path::{Path, PathBuf};

const MARK: char = '\0';

pub fn encode(path: &Path) -> String {
    match path.to_str() {
        Some(text) => text.to_owned(),
        None => {
            let mut out = String::from(MARK);
            for byte in raw_bytes(path.as_os_str()) {
                out.push_str(&format!("{byte:02x}"));
            }
            out
        }
    }
}

/// `None` when the text was not produced by [`encode`].
pub fn decode(text: &str) -> Option<PathBuf> {
    let Some(hex) = text.strip_prefix(MARK) else {
        return (!text.is_empty() && !text.contains(MARK)).then(|| PathBuf::from(text));
    };
    if hex.is_empty() || !hex.len().is_multiple_of(2) || !hex.is_ascii() {
        return None;
    }
    let bytes = (0..hex.len())
        .step_by(2)
        .map(|at| u8::from_str_radix(&hex[at..at + 2], 16).ok())
        .collect::<Option<Vec<u8>>>()?;
    from_raw_bytes(bytes).map(PathBuf::from)
}

#[cfg(unix)]
fn raw_bytes(text: &OsStr) -> Vec<u8> {
    use std::os::unix::ffi::OsStrExt;
    text.as_bytes().to_vec()
}

#[cfg(unix)]
fn from_raw_bytes(bytes: Vec<u8>) -> Option<OsString> {
    use std::os::unix::ffi::OsStringExt;
    Some(OsString::from_vec(bytes))
}

#[cfg(windows)]
fn raw_bytes(text: &OsStr) -> Vec<u8> {
    use std::os::windows::ffi::OsStrExt;
    text.encode_wide().flat_map(u16::to_le_bytes).collect()
}

#[cfg(windows)]
fn from_raw_bytes(bytes: Vec<u8>) -> Option<OsString> {
    use std::os::windows::ffi::OsStringExt;
    let (pairs, []) = bytes.as_chunks::<2>() else {
        return None;
    };
    let wide: Vec<u16> = pairs.iter().map(|pair| u16::from_le_bytes(*pair)).collect();
    Some(OsString::from_wide(&wide))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ordinary_and_accented_paths_stay_readable() {
        for text in ["/home/a/notes.txt", "D:\\Fotos\\café.jpg"] {
            assert_eq!(encode(Path::new(text)), text);
            assert_eq!(decode(text), Some(PathBuf::from(text)));
        }
    }

    #[test]
    fn broken_text_comes_back_exactly() {
        #[cfg(unix)]
        let odd = from_raw_bytes(vec![b'/', b'a', 0xff, 0xfe]).unwrap();
        #[cfg(windows)]
        let odd = from_raw_bytes(vec![b'a', 0, 0x00, 0xd8]).unwrap();
        let path = PathBuf::from(odd);
        assert!(path.to_str().is_none());
        assert_eq!(decode(&encode(&path)), Some(path));
    }

    #[test]
    fn junk_is_refused() {
        for text in ["", "\0", "\0abc", "\0zz", "a\0b", "\0é1"] {
            assert_eq!(decode(text), None, "{text:?}");
        }
    }
}
