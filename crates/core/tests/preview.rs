//! G8: the text part of a quick look.
use kaiju_core::preview::{text, MOST_BYTES};
use std::fs;

#[test]
fn shows_text_in_the_usual_encodings_and_refuses_the_rest() {
    let dir = tempfile::tempdir().unwrap();
    let file = dir.path().join("a");
    let read = |bytes: &[u8]| {
        fs::write(&file, bytes).unwrap();
        text(&file).unwrap().map(|found| found.text)
    };
    assert_eq!(read("Café 🎬".as_bytes()).as_deref(), Some("Café 🎬"));
    assert_eq!(read(b"\xEF\xBB\xBFmark").as_deref(), Some("mark"));
    assert_eq!(read(b"\xFF\xFEh\0i\0").as_deref(), Some("hi"));
    assert_eq!(read(b"an old caf\xE9 menu").as_deref(), Some("an old caf\u{FFFD} menu"));
    assert_eq!(read(b"").as_deref(), Some(""));
    assert_eq!(read(b"PK\x03\x04\0\0"), None);
    assert_eq!(text(dir.path()).unwrap(), None);
}

#[test]
fn a_huge_file_is_cut() {
    let dir = tempfile::tempdir().unwrap();
    let file = dir.path().join("log");
    fs::write(&file, vec![b'a'; MOST_BYTES as usize * 3]).unwrap();
    let found = text(&file).unwrap().unwrap();
    assert!(found.cut);
    assert_eq!(found.text.len() as u64, MOST_BYTES);
}
