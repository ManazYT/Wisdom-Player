// The whole app is the web frontend; the Rust side is just the native window.
// No plugins, no network permissions, no commands exposed.
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .run(tauri::generate_context!())
        .expect("error while running Player");
}
