#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod about;
mod apps;
mod files;
#[cfg(windows)]
mod icons;
mod pictures;
mod places;
mod projects;
mod space;
mod state;

fn main() {
    tauri::Builder::default()
        .manage(state::App::default())
        .register_asynchronous_uri_scheme_protocol("kaiju", pictures::serve())
        .invoke_handler(tauri::generate_handler![
            files::first_rows,
            files::open_folder,
            files::rows,
            files::paths,
            files::jump,
            files::close_folder,
            files::new_folder,
            files::rename,
            files::duplicate,
            files::delete,
            files::transfer,
            files::undo,
            files::cancel,
            files::search,
            files::open_item,
            about::about,
            about::text,
            about::folder_size,
            apps::apps,
            apps::manage_apps,
            places::places,
            projects::find_projects,
            projects::project,
            projects::tools,
            projects::open_in,
            space::scan,
            space::children,
            space::clear,
        ])
        .run(tauri::generate_context!())
        .expect("Kaiju could not start");
}
