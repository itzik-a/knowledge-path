fn main() {
  // the app's own commands, so the capability (capabilities/default.json) can allow them for the live site
  tauri_build::try_build(tauri_build::Attributes::new().app_manifest(tauri_build::AppManifest::new().commands(&[
    "mac_info", "set_shortcut", "set_browser_link", "set_always", "try_browser_link", "tray_status",
    "capture_take", "capture_done", "capture_open_app", "quit_now", "mac_log", "scratch_show", "scratch_hide", "open_take", "follow_map_link",
    "apple_books", "kindle_open", "kindle_run", "kindle_close", "kindle_data", "keychain_get", "keychain_set",
    "apps_list", "app_icon", "app_do",
  ])))
  .expect("tauri build");
}
