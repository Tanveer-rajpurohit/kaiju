use crate::state::{io_failure, path, work, App, Failure};
use kaiju_core::pathcode;
use kaiju_core::projects::{self, Project};
use serde::Serialize;
use std::path::{Path, PathBuf};
use std::process::Command;
use tauri::ipc::Channel;
use tauri::{AppHandle, Manager};

#[derive(Serialize)]
pub struct Card {
    path: String,
    name: String,
    #[serde(flatten)]
    project: Project,
}

fn card(path: &Path, project: Project) -> Card {
    let name = path.file_name().unwrap_or(path.as_os_str()).to_string_lossy().into_owned();
    Card { path: pathcode::encode(path), name, project }
}

#[tauri::command]
pub async fn project(folder: String) -> Result<Option<Card>, Failure> {
    let folder = path(&folder)?;
    work(move || Ok(projects::inspect(&folder).map(|project| card(&folder, project)))).await
}

/// Sends each project as it is found.
#[tauri::command]
pub async fn find_projects(app: AppHandle, roots: Vec<String>, found: Channel<Card>) -> Result<(), Failure> {
    let roots = roots.iter().map(|root| path(root)).collect::<Result<Vec<_>, _>>()?;
    work(move || {
        let app = app.state::<App>();
        let cancel = app.start("projects".into());
        for root in roots {
            projects::find(&root, &cancel, |path, project| {
                let _ = found.send(card(&path, project));
            });
        }
        app.finish("projects", &cancel);
        Ok(())
    })
    .await
}

#[derive(Serialize)]
pub struct Tools {
    editor: Option<&'static str>,
}

#[tauri::command]
pub async fn tools() -> Result<Tools, Failure> {
    work(|| Ok(Tools { editor: editor().map(|(name, _)| name) })).await
}

const EDITORS: &[(&str, &str, &str)] = &[
    // Name, command, and the program file or macOS app.
    ("VS Code", "code", "Code.exe"),
    ("Cursor", "cursor", "Cursor.exe"),
    ("Zed", "zed", "Zed.exe"),
];

/// The program itself, and not the `.cmd` file that starts it: a folder's name would then
/// pass through the command line, where some letters have a meaning.
fn editor() -> Option<(&'static str, PathBuf)> {
    if cfg!(target_os = "macos") {
        let apps = [("VS Code", "Visual Studio Code.app"), ("Cursor", "Cursor.app"), ("Zed", "Zed.app")];
        return apps
            .into_iter()
            .map(|(name, app)| (name, Path::new("/Applications").join(app)))
            .find(|(_, app)| app.is_dir());
    }
    let folders: Vec<_> =
        std::env::split_paths(&std::env::var_os("PATH")?).filter(|at| at.is_absolute()).collect();
    EDITORS.iter().find_map(|(name, command, program)| {
        folders.iter().find_map(|folder| {
            let program = if cfg!(windows) {
                [folder.join(program), folder.parent()?.join(program)].into_iter().find(|at| at.is_file())?
            } else {
                Some(folder.join(command)).filter(|at| at.is_file())?
            };
            Some((*name, program))
        })
    })
}

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Tool {
    Editor,
    Terminal,
}

#[tauri::command]
pub async fn open_in(tool: Tool, folder: String) -> Result<(), Failure> {
    let folder = path(&folder)?;
    work(move || {
        if !folder.is_dir() {
            return Err(io_failure(folder)(std::io::ErrorKind::NotFound.into()));
        }
        let started = match tool {
            Tool::Editor => match editor() {
                Some((_, program)) if cfg!(target_os = "macos") => {
                    Command::new("/usr/bin/open").arg("-a").arg(program).arg(&folder).spawn()
                }
                Some((_, program)) => Command::new(program).arg(&folder).spawn(),
                None => Err(std::io::ErrorKind::NotFound.into()),
            },
            Tool::Terminal => terminal(&folder),
        };
        started.map(drop).map_err(io_failure(folder))
    })
    .await
}

/// The folder is where the terminal starts and is never part of a command, because Windows
/// Terminal reads `;` in one as the start of the next command.
fn terminal(folder: &Path) -> std::io::Result<std::process::Child> {
    if cfg!(target_os = "macos") {
        return Command::new("/usr/bin/open").args(["-a", "Terminal"]).arg(folder).spawn();
    }
    let choices: &[&[&str]] = if cfg!(windows) {
        &[&["wt.exe", "-d", "."], &["powershell.exe", "-NoLogo"]]
    } else {
        &[&["x-terminal-emulator"], &["gnome-terminal"], &["konsole"], &["xterm"]]
    };
    let mut last = std::io::ErrorKind::NotFound.into();
    for words in choices {
        let mut command = Command::new(words[0]);
        command.args(&words[1..]).current_dir(folder);
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            const NEW_WINDOW: u32 = 0x10;
            command.creation_flags(NEW_WINDOW);
        }
        match command.spawn() {
            Ok(child) => return Ok(child),
            Err(error) => last = error,
        }
    }
    Err(last)
}
