use kaiju_core::listing::{first_rows, Kind, Listing, Order, SortBy};
use std::fs;
use std::path::Path;
use std::sync::atomic::AtomicBool;
use std::time::{Duration, Instant};

fn read(folder: &Path, hidden: bool, order: Order) -> Listing {
    Listing::read(folder, hidden, order, &AtomicBool::new(false)).unwrap()
}

fn names(listing: &Listing) -> Vec<&str> {
    listing.entries().iter().map(|entry| entry.name.as_str()).collect()
}

#[test]
fn lists_files_and_folders_with_their_details() {
    let dir = tempfile::tempdir().unwrap();
    fs::write(dir.path().join("a.txt"), "hello").unwrap();
    fs::create_dir(dir.path().join("b")).unwrap();
    let listing = read(dir.path(), false, Order::default());
    let rows = listing.rows(0, 10);
    assert_eq!((rows[0].kind, rows[0].size), (Kind::File, Some(5)));
    assert_eq!((rows[1].kind, rows[1].size), (Kind::Folder, None));
    assert!(rows[0].modified.unwrap() > 1_600_000_000_000);
}

#[test]
fn details_match_what_the_system_says_for_each_file() {
    let dir = tempfile::tempdir().unwrap();
    for n in 0..1_500 {
        fs::write(dir.path().join(format!("{n}{}", " long name".repeat(n % 20))), vec![0; n]).unwrap();
    }
    fs::write(dir.path().join("café 👨‍👩‍👧"), "abc").unwrap();
    fs::create_dir(dir.path().join("folder")).unwrap();
    let listing = read(dir.path(), true, Order::default());
    assert_eq!(listing.entries().len(), 1_502);
    for entry in listing.entries() {
        let meta = listing.path(entry).symlink_metadata().unwrap();
        assert_eq!(entry.size, meta.is_file().then_some(meta.len()), "{}", entry.name);
        assert_eq!(entry.modified, meta.modified().ok(), "{}", entry.name);
        assert_eq!(entry.kind == Kind::Folder, meta.is_dir(), "{}", entry.name);
    }
}

/// The window swaps one for the other, so any difference would make rows jump.
#[test]
fn first_rows_are_the_same_rows_the_full_listing_gives() {
    let dir = tempfile::tempdir().unwrap();
    for n in 0..60 {
        fs::write(dir.path().join(format!("File {n}.txt")), vec![0; n]).unwrap();
        fs::create_dir(dir.path().join(format!("folder {n}"))).unwrap();
    }
    fs::write(dir.path().join(".hidden"), "").unwrap();
    for (hidden, descending, folders_first) in [
        (false, false, false),
        (true, false, false),
        (false, true, false),
        (true, false, true),
        (false, true, true),
    ] {
        let order = Order { by: SortBy::Name, descending, folders_first };
        let first = first_rows(dir.path(), hidden, order, 80).unwrap().unwrap();
        assert_eq!(first, read(dir.path(), hidden, order).rows(0, 80), "{hidden} {order:?}");
    }
    let by_size = Order { by: SortBy::Size, ..Order::default() };
    assert!(first_rows(dir.path(), false, by_size, 80).unwrap().is_none());
}

#[test]
fn hidden_files_appear_only_when_asked() {
    let dir = tempfile::tempdir().unwrap();
    fs::write(dir.path().join(".secret"), "").unwrap();
    fs::write(dir.path().join("open"), "").unwrap();
    assert_eq!(names(&read(dir.path(), false, Order::default())), ["open"]);
    let all = read(dir.path(), true, Order::default());
    assert_eq!(names(&all), [".secret", "open"]);
    assert!(all.entries()[0].hidden);
}

#[test]
fn sorts_by_size_kind_and_folders_first() {
    let dir = tempfile::tempdir().unwrap();
    fs::write(dir.path().join("small.txt"), "1").unwrap();
    fs::write(dir.path().join("large.md"), "12345").unwrap();
    fs::create_dir(dir.path().join("zoo")).unwrap();
    let order = |by, descending, folders_first| Order { by, descending, folders_first };
    let sorted = |order| names(&read(dir.path(), false, order)).join(" ");
    assert_eq!(sorted(order(SortBy::Size, true, false)), "large.md small.txt zoo");
    assert_eq!(sorted(order(SortBy::Kind, false, false)), "zoo large.md small.txt");
    assert_eq!(sorted(order(SortBy::Name, false, true)), "zoo large.md small.txt");
    // Folders stay on top even when the names are reversed.
    assert_eq!(sorted(order(SortBy::Name, true, true)), "zoo small.txt large.md");
}

#[test]
fn asking_past_the_end_gives_fewer_rows() {
    let dir = tempfile::tempdir().unwrap();
    fs::write(dir.path().join("one"), "").unwrap();
    let listing = read(dir.path(), false, Order::default());
    assert_eq!(listing.rows(0, 50).len(), 1);
    assert!(listing.rows(9, 50).is_empty());
}

#[test]
fn a_cancelled_read_stops() {
    let dir = tempfile::tempdir().unwrap();
    fs::write(dir.path().join("one"), "").unwrap();
    let error = Listing::read(dir.path(), false, Order::default(), &AtomicBool::new(true)).unwrap_err();
    assert_eq!(error.kind(), std::io::ErrorKind::Interrupted);
}

#[test]
fn a_folder_big_enough_for_threads_is_complete_and_in_order() {
    let dir = tempfile::tempdir().unwrap();
    for n in (0..5_000).rev() {
        fs::File::create(dir.path().join(format!("f{n}"))).unwrap();
    }
    let expected: Vec<String> = (0..5_000).map(|n| format!("f{n}")).collect();
    assert_eq!(names(&read(dir.path(), false, Order::default())), expected);
}

#[test]
fn a_missing_folder_is_an_error() {
    let dir = tempfile::tempdir().unwrap();
    let missing = dir.path().join("gone");
    assert!(Listing::read(&missing, false, Order::default(), &AtomicBool::new(false)).is_err());
}

/// Kept between runs: creating 100,000 files takes far longer than the test itself.
fn huge_folder() -> std::path::PathBuf {
    let dir = Path::new(env!("CARGO_TARGET_TMPDIR")).join("huge");
    if fs::read_dir(&dir).map(|items| items.count()).unwrap_or(0) != 100_000 {
        fs::create_dir_all(&dir).unwrap();
        std::thread::scope(|scope| {
            for part in 0..8 {
                let dir = &dir;
                scope.spawn(move || {
                    for n in (part..100_000).step_by(8) {
                        fs::File::create(dir.join(format!("file {n}.txt"))).unwrap();
                    }
                });
            }
        });
    }
    dir
}

/// G3. Only meaningful with optimisation: `cargo test --release -- --ignored huge`.
#[test]
#[ignore = "timing test, run in release mode"]
fn huge_folder_gives_first_rows_in_time() {
    let dir = huge_folder();
    let read_only = |folder: &Path| {
        let start = Instant::now();
        let count =
            fs::read_dir(folder).unwrap().filter(|item| item.as_ref().unwrap().metadata().is_ok()).count();
        assert_eq!(count, 100_000);
        start.elapsed()
    };
    println!("system calls alone: {:?}, {:?}", read_only(&dir), read_only(&dir));
    let first = median(|| {
        let rows = first_rows(&dir, false, Order::default(), 100).unwrap().unwrap();
        assert_eq!(rows[2].name, "file 2.txt");
    });
    let everything = median(|| {
        assert_eq!(read(&dir, false, Order::default()).entries().len(), 100_000);
    });
    println!("100,000 files: first rows {first:?}, everything {everything:?}");
    assert!(first < Duration::from_millis(200), "first rows took {first:?}");
    assert!(everything < Duration::from_secs(1), "everything took {everything:?}");
}

fn median(run: impl Fn()) -> Duration {
    let mut times: Vec<Duration> = (0..7)
        .map(|_| {
            let start = Instant::now();
            run();
            start.elapsed()
        })
        .collect();
    times.sort();
    times[3]
}
