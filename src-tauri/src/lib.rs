mod page;

/// Secrets (the sync key) live in the system keychain, never in hani's own files.
const KEYCHAIN_SERVICE: &str = "com.drai.hani";

fn keychain(name: &str) -> Result<keyring::Entry, String> {
  keyring::Entry::new(KEYCHAIN_SERVICE, name).map_err(|e| e.to_string())
}

#[tauri::command]
fn secret_get(name: String) -> Result<Option<String>, String> {
  match keychain(&name)?.get_password() {
    Ok(value) => Ok(Some(value)),
    Err(keyring::Error::NoEntry) => Ok(None),
    Err(e) => Err(e.to_string()),
  }
}

#[tauri::command]
fn secret_set(name: String, value: String) -> Result<(), String> {
  keychain(&name)?.set_password(&value).map_err(|e| e.to_string())
}

#[tauri::command]
fn secret_delete(name: String) -> Result<(), String> {
  match keychain(&name)?.delete_credential() {
    Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
    Err(e) => Err(e.to_string()),
  }
}

/// Off the main thread: a slow site must not freeze the window.
#[tauri::command(async)]
fn read_page(url: String) -> Result<page::Page, String> {
  page::read(&url)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  tauri::Builder::default()
    // All app data is saved on this machine, in a JSON file in the app's data folder.
    .plugin(tauri_plugin_store::Builder::new().build())
    // Backups: a save window, and writing the file to the place picked in it.
    .plugin(tauri_plugin_dialog::init())
    .plugin(tauri_plugin_fs::init())
    .invoke_handler(tauri::generate_handler![secret_get, secret_set, secret_delete, read_page])
    .setup(|app| {
      if cfg!(debug_assertions) {
        app.handle().plugin(
          tauri_plugin_log::Builder::default()
            .level(log::LevelFilter::Info)
            .build(),
        )?;
      }
      Ok(())
    })
    .run(tauri::generate_context!())
    .expect("error while running hani");
}
