use kaiju_core::listing::Listing;
use kaiju_core::ops::{Done, Problem, ProblemKind};
use kaiju_core::pathcode;
use kaiju_core::space::Scan;
use serde::Serialize;
use std::collections::HashMap;
use std::io;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};

/// Shared by all commands. Each lock is held only for a moment, never during file work.
#[derive(Default)]
pub struct App {
    /// By pane, so opening a folder replaces the pane's old one.
    listings: Mutex<HashMap<String, Arc<Listing>>>,
    jobs: Mutex<HashMap<String, Arc<AtomicBool>>>,
    undo: Mutex<Vec<Vec<Done>>>,
    scan: Mutex<Option<Arc<Scan>>>,
}

/// A crash in one command must not make every later one fail.
fn lock<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(PoisonError::into_inner)
}

impl App {
    pub fn listing(&self, pane: &str) -> Option<Arc<Listing>> {
        lock(&self.listings).get(pane).cloned()
    }

    pub fn set_listing(&self, pane: String, listing: Option<Listing>) {
        match listing {
            Some(listing) => lock(&self.listings).insert(pane, Arc::new(listing)),
            None => lock(&self.listings).remove(&pane),
        };
    }

    /// Starts a job that can be cancelled. An older job with the same name is stopped, so a
    /// new search or folder replaces the one before it.
    pub fn start(&self, job: String) -> Arc<AtomicBool> {
        let cancel = Arc::new(AtomicBool::new(false));
        if let Some(old) = lock(&self.jobs).insert(job, cancel.clone()) {
            old.store(true, Ordering::Relaxed);
        }
        cancel
    }

    pub fn finish(&self, job: &str, cancel: &Arc<AtomicBool>) {
        let mut jobs = lock(&self.jobs);
        if jobs.get(job).is_some_and(|current| Arc::ptr_eq(current, cancel)) {
            jobs.remove(job);
        }
    }

    pub fn cancel(&self, job: &str) {
        if let Some(cancel) = lock(&self.jobs).get(job) {
            cancel.store(true, Ordering::Relaxed);
        }
    }

    /// Everything from one user action goes in together, so one undo reverses all of it.
    pub fn remember(&self, done: Vec<Done>) {
        const STEPS_KEPT: usize = 50;
        if done.is_empty() {
            return;
        }
        let mut undo = lock(&self.undo);
        undo.push(done);
        if undo.len() > STEPS_KEPT {
            undo.remove(0);
        }
    }

    pub fn last_action(&self) -> Option<Vec<Done>> {
        lock(&self.undo).pop()
    }

    pub fn scan(&self) -> Option<Arc<Scan>> {
        lock(&self.scan).clone()
    }

    pub fn set_scan(&self, scan: Scan) {
        *lock(&self.scan) = Some(Arc::new(scan));
    }
}

/// An error in the form the window shows.
#[derive(Clone, Debug, Serialize)]
pub struct Failure {
    pub kind: ProblemKind,
    pub message: String,
}

impl From<Problem> for Failure {
    fn from(problem: Problem) -> Self {
        Failure { kind: problem.kind(), message: problem.to_string() }
    }
}

pub fn io_failure(path: PathBuf) -> impl FnOnce(io::Error) -> Failure {
    move |error| Problem::Io { path, error }.into()
}

pub fn path(text: &str) -> Result<PathBuf, Failure> {
    let path = pathcode::decode(text).ok_or(Problem::Refused("This is not a valid path."))?;
    if path.is_absolute() {
        Ok(path)
    } else {
        Err(Problem::Refused("Type the full path, starting from the drive.").into())
    }
}

/// File work can take minutes, so it runs away from the threads that answer the window.
pub async fn work<T: Send + 'static>(
    run: impl FnOnce() -> Result<T, Failure> + Send + 'static,
) -> Result<T, Failure> {
    tauri::async_runtime::spawn_blocking(run).await.unwrap_or_else(|_| {
        Err(Problem::Refused("Something went wrong inside Kaiju. Nothing was replaced.").into())
    })
}
