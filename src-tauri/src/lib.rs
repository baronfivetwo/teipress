use serde::Serialize;
use std::collections::HashSet;
use std::io::{Read, Write};
use std::net::{SocketAddr, TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::{Manager, RunEvent, State};
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons, MessageDialogKind};

const BACKEND_STARTUP_TIMEOUT: Duration = Duration::from_secs(25);
const HEALTH_POLL_INTERVAL: Duration = Duration::from_millis(150);

struct BackendRuntime {
    url: String,
    port: u16,
    ready: AtomicBool,
    child: Mutex<Option<Child>>,
    startup_error: Mutex<Option<String>>,
}

impl BackendRuntime {
    fn shutdown(&self) {
        if let Ok(mut guard) = self.child.lock() {
            if let Some(mut child) = guard.take() {
                let _ = child.kill();
                let _ = child.wait();
            }
        }
    }
}

impl Drop for BackendRuntime {
    fn drop(&mut self) {
        self.shutdown();
    }
}

struct BackendState(Arc<BackendRuntime>);

struct ApprovedPaths(Mutex<HashSet<PathBuf>>);

struct LastBrowseDir(Mutex<Option<PathBuf>>);

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct OpenedFile {
    path: String,
    file_name: String,
    content: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct SavedFile {
    path: String,
    file_name: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ImportedRawDocument {
    file_name: String,
    content: Option<String>,
    base64_content: Option<String>,
}

fn load_persisted_last_dir(app: &tauri::AppHandle) -> Option<PathBuf> {
    let dir = app.path().app_data_dir().ok()?;
    let saved = std::fs::read_to_string(dir.join("last-browse-dir.txt")).ok()?;
    let path = PathBuf::from(saved.trim());
    if path.is_dir() { Some(path) } else { None }
}

fn remember_parent_dir(
    app: &tauri::AppHandle,
    last_dir: &LastBrowseDir,
    file_path: &Path,
) {
    let Some(parent) = file_path.parent() else {
        return;
    };
    if !parent.is_dir() {
        return;
    }
    if let Ok(mut guard) = last_dir.0.lock() {
        *guard = Some(parent.to_path_buf());
    }
    if let Ok(data_dir) = app.path().app_data_dir() {
        let _ = std::fs::create_dir_all(&data_dir);
        let _ = std::fs::write(
            data_dir.join("last-browse-dir.txt"),
            parent.to_string_lossy().as_bytes(),
        );
    }
}

fn current_last_dir(last_dir: &LastBrowseDir) -> Option<PathBuf> {
    last_dir
        .0
        .lock()
        .ok()
        .and_then(|g| g.clone())
        .filter(|p| p.is_dir())
}

fn encode_base64(bytes: &[u8]) -> String {
    const TABLE: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity(bytes.len().div_ceil(3) * 4);
    for chunk in bytes.chunks(3) {
        let b0 = chunk[0] as u32;
        let b1 = if chunk.len() > 1 { chunk[1] as u32 } else { 0 };
        let b2 = if chunk.len() > 2 { chunk[2] as u32 } else { 0 };
        let n = (b0 << 16) | (b1 << 8) | b2;
        out.push(TABLE[((n >> 18) & 63) as usize] as char);
        out.push(TABLE[((n >> 12) & 63) as usize] as char);
        out.push(if chunk.len() > 1 {
            TABLE[((n >> 6) & 63) as usize] as char
        } else {
            '='
        });
        out.push(if chunk.len() > 2 {
            TABLE[(n & 63) as usize] as char
        } else {
            '='
        });
    }
    out
}

fn find_free_loopback_port() -> Result<u16, String> {
    let listener = TcpListener::bind("127.0.0.1:0")
        .map_err(|e| format!("Failed to allocate local port for backend: {e}"))?;
    listener
        .local_addr()
        .map(|addr| addr.port())
        .map_err(|e| format!("Failed to read allocated local port: {e}"))
}

fn is_backend_healthy(port: u16) -> bool {
    let addr = SocketAddr::from(([127, 0, 0, 1], port));
    let Ok(mut stream) = TcpStream::connect_timeout(&addr, Duration::from_millis(250)) else {
        return false;
    };
    let _ = stream.set_read_timeout(Some(Duration::from_millis(500)));
    let _ = stream.set_write_timeout(Some(Duration::from_millis(500)));
    if stream
        .write_all(b"GET /api/schemas HTTP/1.1\r\nHost: 127.0.0.1\r\nConnection: close\r\n\r\n")
        .is_err()
    {
        return false;
    }
    let mut buf = [0u8; 64];
    match stream.read(&mut buf) {
        Ok(n) if n > 0 => {
            let head = String::from_utf8_lossy(&buf[..n]);
            head.starts_with("HTTP/1.1 200") || head.starts_with("HTTP/1.0 200")
        }
        _ => false,
    }
}

fn java_executable_in_jre(jre_dir: &Path) -> Option<PathBuf> {
    #[cfg(target_os = "windows")]
    let candidates = ["javaw.exe", "java.exe"];
    #[cfg(not(target_os = "windows"))]
    let candidates = ["java"];

    for bin in candidates {
        let candidate = jre_dir.join("bin").join(bin);
        if candidate.is_file() {
            return Some(candidate);
        }
    }
    None
}

fn locate_backend_paths(app: &tauri::AppHandle) -> Result<(PathBuf, PathBuf), String> {
    // 1. Installed / bundled Tauri resources directory
    if let Ok(resource_dir) = app.path().resource_dir() {
        let backend_dir = resource_dir.join("backend");
        let jar_path = backend_dir.join("teipress.jar");
        if jar_path.is_file() {
            let java_bin = java_executable_in_jre(&backend_dir.join("jre"))
                .unwrap_or_else(|| PathBuf::from("java"));
            return Ok((java_bin, jar_path));
        }
    }

    // 2. Local development fallback: src-tauri/resources/backend or ../target/teipress.jar
    let manifest_dir = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
    let dev_backend_dir = manifest_dir.join("resources").join("backend");
    let dev_jar = dev_backend_dir.join("teipress.jar");
    if dev_jar.is_file() {
        let java_bin = java_executable_in_jre(&dev_backend_dir.join("jre"))
            .unwrap_or_else(|| PathBuf::from("java"));
        return Ok((java_bin, dev_jar));
    }

    let maven_jar = manifest_dir
        .parent()
        .unwrap_or(&manifest_dir)
        .join("target")
        .join("teipress.jar");
    if maven_jar.is_file() {
        return Ok((PathBuf::from("java"), maven_jar));
    }

    Err(
        "Could not locate bundled teipress.jar. Run `./mvnw clean verify -Ptauri-backend -DskipFrontend=true` first."
            .to_string(),
    )
}

fn spawn_backend_process(app: &tauri::AppHandle) -> Arc<BackendRuntime> {
    // Allow explicit override (e.g., pointing at a manually started Spring Boot server)
    if let Ok(explicit_url) = std::env::var("TEIPRESS_API_URL") {
        let trimmed = explicit_url.trim().trim_end_matches('/').to_string();
        if !trimmed.is_empty() {
            return Arc::new(BackendRuntime {
                url: trimmed,
                port: 0,
                ready: AtomicBool::new(true),
                child: Mutex::new(None),
                startup_error: Mutex::new(None),
            });
        }
    }

    // In local dev mode, reuse an already-running Spring Boot server on :8080 if present
    if cfg!(debug_assertions) && is_backend_healthy(8080) {
        return Arc::new(BackendRuntime {
            url: "http://127.0.0.1:8080".to_string(),
            port: 8080,
            ready: AtomicBool::new(true),
            child: Mutex::new(None),
            startup_error: Mutex::new(None),
        });
    }

    let port = match find_free_loopback_port() {
        Ok(p) => p,
        Err(err) => {
            return Arc::new(BackendRuntime {
                url: String::new(),
                port: 0,
                ready: AtomicBool::new(false),
                child: Mutex::new(None),
                startup_error: Mutex::new(Some(err)),
            });
        }
    };

    let (java_bin, jar_path) = match locate_backend_paths(app) {
        Ok(paths) => paths,
        Err(err) => {
            return Arc::new(BackendRuntime {
                url: format!("http://127.0.0.1:{port}"),
                port,
                ready: AtomicBool::new(false),
                child: Mutex::new(None),
                startup_error: Mutex::new(Some(err)),
            });
        }
    };

    let mut cmd = Command::new(&java_bin);
    cmd.arg("-Dserver.address=127.0.0.1")
        .arg(format!("-Dserver.port={port}"))
        .arg("-Dtei.desktop=true")
        .arg("-Dtei.browser.auto-open=false")
        .arg("-Djava.awt.headless=true")
        .arg("-jar")
        .arg(&jar_path)
        .stdin(Stdio::null());

    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }

    match cmd.spawn() {
        Ok(child) => Arc::new(BackendRuntime {
            url: format!("http://127.0.0.1:{port}"),
            port,
            ready: AtomicBool::new(false),
            child: Mutex::new(Some(child)),
            startup_error: Mutex::new(None),
        }),
        Err(err) => Arc::new(BackendRuntime {
            url: format!("http://127.0.0.1:{port}"),
            port,
            ready: AtomicBool::new(false),
            child: Mutex::new(None),
            startup_error: Mutex::new(Some(format!(
                "Failed to launch embedded TeiPress backend ({}): {err}",
                java_bin.display()
            ))),
        }),
    }
}

#[tauri::command]
async fn get_backend_url(state: State<'_, BackendState>) -> Result<String, String> {
    let runtime = Arc::clone(&state.0);
    tauri::async_runtime::spawn_blocking(move || {
        if runtime.ready.load(Ordering::Acquire) {
            return Ok(runtime.url.clone());
        }

        if let Ok(err_guard) = runtime.startup_error.lock() {
            if let Some(err) = err_guard.as_ref() {
                return Err(err.clone());
            }
        }

        let deadline = Instant::now() + BACKEND_STARTUP_TIMEOUT;
        while Instant::now() < deadline {
            if is_backend_healthy(runtime.port) {
                runtime.ready.store(true, Ordering::Release);
                return Ok(runtime.url.clone());
            }

            if let Ok(mut child_guard) = runtime.child.lock() {
                if let Some(child) = child_guard.as_mut() {
                    if let Ok(Some(status)) = child.try_wait() {
                        return Err(format!(
                            "Embedded TeiPress validation backend exited unexpectedly ({status})."
                        ));
                    }
                }
            }

            std::thread::sleep(HEALTH_POLL_INTERVAL);
        }

        Err("Timed out waiting for embedded TeiPress validation backend to start.".to_string())
    })
    .await
    .map_err(|e| format!("Backend readiness check failed: {e}"))?
}

fn display_file_name(path: &Path) -> String {
    path.file_name()
        .and_then(|name| name.to_str())
        .map(str::to_string)
        .unwrap_or_else(|| "untitled.tei.xml".to_string())
}

#[tauri::command]
async fn confirm_dialog(
    window: tauri::WebviewWindow,
    title: String,
    message: String,
) -> bool {
    let (tx, mut rx) = tauri::async_runtime::channel(1);
    window
        .dialog()
        .message(&message)
        .title(&title)
        .kind(MessageDialogKind::Warning)
        .buttons(MessageDialogButtons::OkCancel)
        .show(move |confirmed| {
            let _ = tx.try_send(confirmed);
        });
    rx.recv().await.unwrap_or(false)
}

#[tauri::command]
async fn open_tei_file_dialog(
    app: tauri::AppHandle,
    window: tauri::WebviewWindow,
    approved: State<'_, ApprovedPaths>,
    last_dir: State<'_, LastBrowseDir>,
) -> Result<Option<OpenedFile>, String> {
    let mut dialog = window
        .dialog()
        .file()
        .set_parent(&window)
        .set_title("Open TEI XML File")
        .add_filter("TEI XML", &["xml"]);
    if let Some(dir) = current_last_dir(&last_dir) {
        dialog = dialog.set_directory(dir);
    }

    let (tx, mut rx) = tauri::async_runtime::channel(1);
    dialog.pick_file(move |picked| {
        let _ = tx.try_send(picked);
    });
    let Some(file_path) = rx.recv().await.flatten() else {
        return Ok(None);
    };

    let path = file_path
        .into_path()
        .map_err(|e| format!("Unsupported file path: {e}"))?;
    let content = std::fs::read_to_string(&path)
        .map_err(|e| format!("Failed to read {}: {e}", path.display()))?;

    remember_parent_dir(&app, &last_dir, &path);
    if let Ok(mut set) = approved.0.lock() {
        set.insert(path.clone());
    }

    Ok(Some(OpenedFile {
        file_name: display_file_name(&path),
        path: path.to_string_lossy().into_owned(),
        content,
    }))
}

#[tauri::command]
async fn import_document_dialog(
    app: tauri::AppHandle,
    window: tauri::WebviewWindow,
    last_dir: State<'_, LastBrowseDir>,
) -> Result<Option<ImportedRawDocument>, String> {
    let mut dialog = window
        .dialog()
        .file()
        .set_parent(&window)
        .set_title("Import Document into TEI")
        .add_filter(
            "Supported Documents",
            &["txt", "md", "markdown", "tex", "latex", "docx", "xml", "zip"],
        );
    if let Some(dir) = current_last_dir(&last_dir) {
        dialog = dialog.set_directory(dir);
    }

    let (tx, mut rx) = tauri::async_runtime::channel(1);
    dialog.pick_file(move |picked| {
        let _ = tx.try_send(picked);
    });
    let Some(file_path) = rx.recv().await.flatten() else {
        return Ok(None);
    };

    let path = file_path
        .into_path()
        .map_err(|e| format!("Unsupported import file path: {e}"))?;
    remember_parent_dir(&app, &last_dir, &path);

    let file_name = display_file_name(&path);
    let lower = file_name.to_lowercase();
    if lower.ends_with(".docx") || lower.ends_with(".zip") {
        let bytes = std::fs::read(&path)
            .map_err(|e| format!("Failed to read {}: {e}", path.display()))?;
        Ok(Some(ImportedRawDocument {
            file_name,
            content: None,
            base64_content: Some(encode_base64(&bytes)),
        }))
    } else {
        let content = std::fs::read_to_string(&path)
            .map_err(|e| format!("Failed to read {}: {e}", path.display()))?;
        Ok(Some(ImportedRawDocument {
            file_name,
            content: Some(content),
            base64_content: None,
        }))
    }
}

#[tauri::command]
async fn save_tei_file_dialog(
    app: tauri::AppHandle,
    window: tauri::WebviewWindow,
    approved: State<'_, ApprovedPaths>,
    last_dir: State<'_, LastBrowseDir>,
    suggested_name: String,
    content: String,
) -> Result<Option<SavedFile>, String> {
    let mut dialog = window
        .dialog()
        .file()
        .set_parent(&window)
        .set_title("Save TEI XML File")
        .set_file_name(&suggested_name)
        .add_filter("TEI XML", &["xml"]);
    if let Some(dir) = current_last_dir(&last_dir) {
        dialog = dialog.set_directory(dir);
    }

    let (tx, mut rx) = tauri::async_runtime::channel(1);
    dialog.save_file(move |picked| {
        let _ = tx.try_send(picked);
    });
    let Some(file_path) = rx.recv().await.flatten() else {
        return Ok(None);
    };

    let path = file_path
        .into_path()
        .map_err(|e| format!("Unsupported save path: {e}"))?;
    std::fs::write(&path, content)
        .map_err(|e| format!("Failed to save {}: {e}", path.display()))?;

    remember_parent_dir(&app, &last_dir, &path);
    if let Ok(mut set) = approved.0.lock() {
        set.insert(path.clone());
    }

    Ok(Some(SavedFile {
        file_name: display_file_name(&path),
        path: path.to_string_lossy().into_owned(),
    }))
}

#[tauri::command]
async fn write_tei_file(
    approved: State<'_, ApprovedPaths>,
    path: String,
    content: String,
) -> Result<(), String> {
    let path_buf = PathBuf::from(&path);
    let is_approved = approved
        .0
        .lock()
        .map(|set| set.contains(&path_buf))
        .unwrap_or(false);
    if !is_approved {
        return Err("Refusing to write to a file that was not opened or selected via a save dialog.".to_string());
    }

    std::fs::write(&path_buf, content)
        .map_err(|e| format!("Failed to save {}: {e}", path_buf.display()))
}

#[tauri::command]
async fn save_export_file_dialog(
    app: tauri::AppHandle,
    window: tauri::WebviewWindow,
    last_dir: State<'_, LastBrowseDir>,
    suggested_name: String,
    filter_name: String,
    extension: String,
    content: String,
) -> Result<Option<SavedFile>, String> {
    let ext = extension.trim_start_matches('.').to_string();
    let mut dialog = window
        .dialog()
        .file()
        .set_parent(&window)
        .set_title("Export Document")
        .set_file_name(&suggested_name)
        .add_filter(&filter_name, &[ext.as_str()]);
    if let Some(dir) = current_last_dir(&last_dir) {
        dialog = dialog.set_directory(dir);
    }

    let (tx, mut rx) = tauri::async_runtime::channel(1);
    dialog.save_file(move |picked| {
        let _ = tx.try_send(picked);
    });
    let Some(file_path) = rx.recv().await.flatten() else {
        return Ok(None);
    };

    let path = file_path
        .into_path()
        .map_err(|e| format!("Unsupported export path: {e}"))?;
    std::fs::write(&path, content)
        .map_err(|e| format!("Failed to save {}: {e}", path.display()))?;
    remember_parent_dir(&app, &last_dir, &path);

    Ok(Some(SavedFile {
        file_name: display_file_name(&path),
        path: path.to_string_lossy().into_owned(),
    }))
}

#[tauri::command]
fn quit_app(app: tauri::AppHandle, state: State<'_, BackendState>) {
    state.0.shutdown();
    app.exit(0);
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(ApprovedPaths(Mutex::new(HashSet::new())))
        .setup(|app| {
            let initial_last_dir = load_persisted_last_dir(app.handle());
            app.manage(LastBrowseDir(Mutex::new(initial_last_dir)));
            let runtime = spawn_backend_process(app.handle());
            app.manage(BackendState(runtime));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_backend_url,
            confirm_dialog,
            open_tei_file_dialog,
            import_document_dialog,
            save_tei_file_dialog,
            write_tei_file,
            save_export_file_dialog,
            quit_app
        ])
        .build(tauri::generate_context!())
        .expect("error while building TeiPress desktop application");

    app.run(|app_handle, event| {
        if let RunEvent::Exit = event {
            if let Some(state) = app_handle.try_state::<BackendState>() {
                state.0.shutdown();
            }
        }
    });
}
