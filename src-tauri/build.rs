use std::fs;
use std::path::{Path, PathBuf};

/// `jlink` emits some files (notably `jre/legal/*`) as read-only (`0444`).
/// On incremental Cargo/Tauri builds, `tauri_build` copies `resources/backend/`
/// over `target/<profile>/backend/` and fails with `Permission denied` unless
/// those files are writable. Clear the read-only flag before invoking `tauri_build`.
fn make_writable_recursive(dir: &Path) {
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        if let Ok(meta) = fs::symlink_metadata(&path) {
            if meta.file_type().is_symlink() {
                continue;
            }
            let mut perms = meta.permissions();
            if perms.readonly() {
                perms.set_readonly(false);
                let _ = fs::set_permissions(&path, perms);
            }
            if meta.is_dir() {
                make_writable_recursive(&path);
            }
        }
    }
}

fn main() {
    if let Ok(manifest_dir) = std::env::var("CARGO_MANIFEST_DIR") {
        let root = PathBuf::from(&manifest_dir);
        make_writable_recursive(&root.join("resources").join("backend"));

        if let Ok(profile) = std::env::var("PROFILE") {
            let target_dir = std::env::var("CARGO_TARGET_DIR")
                .map(PathBuf::from)
                .unwrap_or_else(|_| root.join("target"));
            make_writable_recursive(&target_dir.join(profile).join("backend"));
        }
    }

    tauri_build::build()
}
