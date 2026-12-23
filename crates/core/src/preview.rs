//! The first part of a text file, for a quick look.

use serde::Serialize;
use std::fs::File;
use std::io::{self, Read};
use std::path::Path;

/// More than anyone reads in a quick look, and small enough to show at once.
pub const MOST_BYTES: u64 = 256 * 1024;

#[derive(Debug, PartialEq, Eq, Serialize)]
pub struct Text {
    pub text: String,
    /// True when the file goes on after this.
    pub cut: bool,
}

/// `None` when the file is not text.
pub fn text(path: &Path) -> io::Result<Option<Text>> {
    // Opening a pipe or a device could wait forever.
    if !path.metadata()?.is_file() {
        return Ok(None);
    }
    let file = File::open(path)?;
    let mut bytes = Vec::new();
    file.take(MOST_BYTES + 1).read_to_end(&mut bytes)?;
    let cut = bytes.len() as u64 > MOST_BYTES;
    bytes.truncate(MOST_BYTES as usize);
    let wide = |join: fn([u8; 2]) -> u16, bytes: &[u8]| {
        let units: Vec<u16> = bytes.chunks_exact(2).map(|pair| join([pair[0], pair[1]])).collect();
        String::from_utf16_lossy(&units)
    };
    let text = match bytes.as_slice() {
        [0xFF, 0xFE, rest @ ..] => wide(u16::from_le_bytes, rest),
        [0xFE, 0xFF, rest @ ..] => wide(u16::from_be_bytes, rest),
        [0xEF, 0xBB, 0xBF, rest @ ..] => String::from_utf8_lossy(rest).into_owned(),
        all if all.contains(&0) => return Ok(None),
        all => {
            let text = String::from_utf8_lossy(all);
            // A few odd letters are an old encoding. Many of them are not text at all.
            let odd = text.chars().filter(|letter| *letter == '\u{FFFD}').count();
            if odd * 10 > text.chars().count() {
                return Ok(None);
            }
            text.into_owned()
        }
    };
    Ok(Some(Text { text, cut }))
}
