#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod files;
mod places;
mod space;
mod state;

fn main() {
    tauri::Builder::default()
        .manage(state::App::default())
        .invoke_handler(tauri::generate_handler![
            files::first_rows,
            files::open_folder,
            files::rows,
            files::paths,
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
            places::places,
            space::scan,
            space::children,
            space::clear,
        ])
        .run(tauri::generate_context!())
        .expect("Kaiju could not start");
}
