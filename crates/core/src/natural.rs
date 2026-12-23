//! Name order the way Finder does it: case ignored, and `file2` before `file10`.

use std::cmp::Ordering;

/// Turns a name into bytes that sort correctly on their own. Built once per name, because
/// working this out again for each comparison made a 100,000 file folder miss its time limit.
pub fn key(name: &str) -> Box<[u8]> {
    let mut key = Vec::with_capacity(name.len() + 8);
    let mut rest = name;
    while let Some(next) = rest.chars().next() {
        if next.is_ascii_digit() {
            let end = rest.find(|c: char| !c.is_ascii_digit()).unwrap_or(rest.len());
            let number = rest[..end].trim_start_matches('0');
            // More digits means a bigger number. The leading '0' keeps numbers in their usual
            // place among other characters.
            key.push(b'0');
            key.extend_from_slice(&(number.len() as u32).to_be_bytes());
            key.extend_from_slice(number.as_bytes());
            rest = &rest[end..];
        } else {
            for lower in next.to_lowercase() {
                key.extend_from_slice(lower.encode_utf8(&mut [0; 4]).as_bytes());
            }
            rest = &rest[next.len_utf8()..];
        }
    }
    key.into_boxed_slice()
}

/// Compares two names with their keys. Names that differ only by case or leading zeros fall
/// back to the plain text, so the order is always the same.
pub fn compare(a: (&[u8], &str), b: (&[u8], &str)) -> Ordering {
    a.0.cmp(b.0).then_with(|| a.1.cmp(b.1))
}

#[cfg(test)]
mod tests {
    use super::{compare as compare_keys, key};
    use std::cmp::Ordering;

    fn compare(a: &str, b: &str) -> Ordering {
        compare_keys((&key(a), a), (&key(b), b))
    }

    fn sorted(mut names: Vec<&str>) -> Vec<&str> {
        names.sort_by(|a, b| compare(a, b));
        names
    }

    #[test]
    fn numbers_sort_by_value() {
        assert_eq!(sorted(vec!["file10", "file2", "File1", "file"]), ["file", "File1", "file2", "file10"]);
    }

    #[test]
    fn numbers_too_big_for_any_integer_still_sort() {
        let big = format!("a{}", "9".repeat(60));
        let bigger = format!("a1{}", "0".repeat(60));
        assert_eq!(compare(&big, &bigger), Ordering::Less);
    }

    #[test]
    fn names_that_look_equal_keep_a_fixed_order() {
        assert_ne!(compare("a01", "a1"), Ordering::Equal);
        assert_ne!(compare("Readme", "readme"), Ordering::Equal);
        assert_eq!(compare("a01", "a1"), compare("a1", "a01").reverse());
    }

    #[test]
    fn accented_names_sort() {
        assert_eq!(sorted(vec!["É10", "é2", "e"]), ["e", "é2", "É10"]);
    }
}
