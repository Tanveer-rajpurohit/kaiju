#![allow(dead_code)]
use kaiju_core::bin::{Bin, Ticket};
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::{fs, io};

/// Stands in for the real bin, so tests can look inside it.
pub struct FakeBin {
    pub dir: tempfile::TempDir,
    next: AtomicUsize,
}

impl FakeBin {
    pub fn new() -> Self {
        FakeBin { dir: tempfile::tempdir().unwrap(), next: AtomicUsize::new(0) }
    }

    pub fn count(&self) -> usize {
        fs::read_dir(self.dir.path()).unwrap().count()
    }
}

impl Bin for FakeBin {
    fn put(&self, path: &Path) -> io::Result<Ticket> {
        let slot = self.dir.path().join(self.next.fetch_add(1, Ordering::Relaxed).to_string());
        fs::create_dir(&slot)?;
        fs::rename(path, slot.join("item"))?;
        fs::write(slot.join("from"), path.to_str().unwrap())?;
        Ok(Ticket::new(slot))
    }

    fn restore(&self, ticket: &Ticket) -> io::Result<()> {
        let slot = PathBuf::from(ticket.id().unwrap());
        let from = PathBuf::from(fs::read_to_string(slot.join("from"))?);
        if from.exists() {
            return Err(io::ErrorKind::AlreadyExists.into());
        }
        fs::rename(slot.join("item"), from)?;
        fs::remove_dir_all(slot)
    }
}

/// A bin that never works, like a network drive.
pub struct NoBin;

impl Bin for NoBin {
    fn put(&self, _: &Path) -> io::Result<Ticket> {
        Err(io::Error::other("no bin here"))
    }
    fn restore(&self, _: &Ticket) -> io::Result<()> {
        Err(io::Error::other("no bin here"))
    }
}

/// Every file below `root` with its content, by relative path.
pub fn contents(root: &Path) -> BTreeMap<String, Vec<u8>> {
    fn walk(root: &Path, dir: &Path, out: &mut BTreeMap<String, Vec<u8>>) {
        for item in fs::read_dir(dir).into_iter().flatten() {
            let path = item.unwrap().path();
            let meta = path.symlink_metadata().unwrap();
            if meta.is_dir() {
                walk(root, &path, out);
            } else if meta.is_file() {
                let name = path.strip_prefix(root).unwrap().to_str().unwrap().replace('\\', "/");
                out.insert(name, fs::read(&path).unwrap());
            }
        }
    }
    let mut out = BTreeMap::new();
    walk(root, root, &mut out);
    out
}

/// A small project: nested folders, an empty file, an accented name and one file over 1 MB.
pub fn sample(root: &Path) {
    fs::create_dir_all(root.join("src/deep")).unwrap();
    fs::create_dir(root.join("empty")).unwrap();
    fs::write(root.join("readme.md"), "hello").unwrap();
    fs::write(root.join("src/none"), "").unwrap();
    fs::write(root.join("src/deep/café.txt"), "bonjour").unwrap();
    let big: Vec<u8> = (0..2_500_000u32).map(|n| (n % 251) as u8).collect();
    fs::write(root.join("src/big.bin"), big).unwrap();
}

/// Links a folder in whatever way needs no special rights.
pub fn link_folder(target: &Path, at: &Path) {
    #[cfg(unix)]
    std::os::unix::fs::symlink(target, at).unwrap();
    #[cfg(windows)]
    kaiju_core::ops::link::junction(target, at).unwrap();
}
