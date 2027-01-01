interface TauriCoreApi {
  invoke: <T = unknown>(
    cmd: string,
    args?: Record<string, unknown>
  ) => Promise<T>;
}

interface GlobalTauriWindow extends Window {
  __TAURI__?: {
    core?: TauriCoreApi;
  };
}

export interface TauriOpenedFile {
  path: string;
  fileName: string;
  content: string;
}

export interface TauriSavedFile {
  path: string;
  fileName: string;
}

export interface TauriImportedDocument {
  fileName: string;
  content?: string | null;
  base64Content?: string | null;
}

function getTauriInvoke(): TauriCoreApi["invoke"] | null {
  if (typeof window === "undefined") return null;
  const invoke = (window as GlobalTauriWindow).__TAURI__?.core?.invoke;
  return typeof invoke === "function" ? invoke : null;
}

export function isTauriDesktop(): boolean {
  return getTauriInvoke() !== null;
}

let backendUrlPromise: Promise<string> | null = null;

/**
 * Resolves the Spring Boot API origin.
 * - In the Tauri desktop app, asks Rust for the loopback URL of the managed Spring Boot sidecar
 *   (which waits until Spring Boot is listening).
 * - In a standard browser / Vite dev server, returns "" so relative `/api/...` paths are used.
 */
export function getApiBaseUrl(): Promise<string> {
  const invoke = getTauriInvoke();
  if (!invoke) {
    return Promise.resolve("");
  }

  if (!backendUrlPromise) {
    backendUrlPromise = invoke<string>("get_backend_url")
      .then((url) => url.replace(/\/+$/, ""))
      .catch((err) => {
        backendUrlPromise = null;
        throw err;
      });
  }

  return backendUrlPromise;
}

export async function buildApiUrl(path: string): Promise<string> {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const base = await getApiBaseUrl();
  return `${base}${normalizedPath}`;
}

export async function tauriOpenTeiFile(): Promise<TauriOpenedFile | null> {
  const invoke = getTauriInvoke();
  if (!invoke) return null;
  return invoke<TauriOpenedFile | null>("open_tei_file_dialog");
}

export async function tauriPickImportDocument(): Promise<TauriImportedDocument | null> {
  const invoke = getTauriInvoke();
  if (!invoke) return null;
  return invoke<TauriImportedDocument | null>("import_document_dialog");
}

export async function tauriSaveTeiFileAs(
  suggestedName: string,
  content: string
): Promise<TauriSavedFile | null> {
  const invoke = getTauriInvoke();
  if (!invoke) return null;
  return invoke<TauriSavedFile | null>("save_tei_file_dialog", {
    suggestedName,
    content,
  });
}

export async function tauriWriteTeiFile(
  path: string,
  content: string
): Promise<void> {
  const invoke = getTauriInvoke();
  if (!invoke) {
    throw new Error("Tauri desktop runtime is not available.");
  }
  await invoke<void>("write_tei_file", { path, content });
}

export async function tauriSaveExportFile(
  suggestedName: string,
  filterName: string,
  extension: string,
  content: string
): Promise<TauriSavedFile | null> {
  const invoke = getTauriInvoke();
  if (!invoke) return null;
  return invoke<TauriSavedFile | null>("save_export_file_dialog", {
    suggestedName,
    filterName,
    extension,
    content,
  });
}

export async function confirmAction(
  message: string,
  title = "TeiPress"
): Promise<boolean> {
  const invoke = getTauriInvoke();
  if (invoke) {
    return invoke<boolean>("confirm_dialog", { title, message });
  }
  return window.confirm(message);
}

export async function tauriQuitApp(): Promise<void> {
  const invoke = getTauriInvoke();
  if (!invoke) {
    throw new Error("Tauri desktop runtime is not available.");
  }
  await invoke<void>("quit_app");
}
