import { useCallback, useEffect, useState } from "react";
import { TeiEditor } from "./TeiEditor";
import {
  buildApiUrl,
  confirmAction,
  isTauriDesktop,
  tauriQuitApp,
} from "./tauriBridge";
import "./TeiEditor.css";

type ThemePreference = "system" | "light" | "dark";

const THEME_STORAGE_KEY = "teipress-theme";
const LEGACY_THEME_STORAGE_KEY = "tei-editor-theme";

const RAW_APP_VERSION = import.meta.env.VITE_APP_VERSION?.trim();
const APP_VERSION = RAW_APP_VERSION
  ? RAW_APP_VERSION.startsWith("v")
    ? RAW_APP_VERSION
    : `v${RAW_APP_VERSION}`
  : "dev";

function loadInitialTheme(): ThemePreference {
  try {
    const saved =
      window.localStorage.getItem(THEME_STORAGE_KEY) ??
      window.localStorage.getItem(LEGACY_THEME_STORAGE_KEY);
    if (saved === "light" || saved === "dark" || saved === "system") {
      return saved;
    }
  } catch {
    // Ignore storage access errors
  }
  return "dark";
}

export default function App() {
  const [theme, setTheme] = useState<ThemePreference>(loadInitialTheme);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [canQuit, setCanQuit] = useState<boolean>(() => isTauriDesktop());
  const [isStopped, setIsStopped] = useState(false);
  const [quitError, setQuitError] = useState<string | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === "system") {
      delete root.dataset.theme;
    } else {
      root.dataset.theme = theme;
    }

    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage access errors
    }
  }, [theme]);

  useEffect(() => {
    if (isTauriDesktop()) return;
    let active = true;
    buildApiUrl("/api/app/info")
      .then((url) => fetch(url))
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { canShutdown?: boolean } | null) => {
        if (active && data?.canShutdown) {
          setCanQuit(true);
        }
      })
      .catch(() => {
        // Ignore when backend is unreachable
      });
    return () => {
      active = false;
    };
  }, []);

  const handleQuit = useCallback(async () => {
    if (
      hasUnsavedChanges &&
      !(await confirmAction(
        "You have unsaved changes. Quit TeiPress anyway?",
        "Quit TeiPress"
      ))
    ) {
      return;
    }

    setQuitError(null);
    try {
      if (isTauriDesktop()) {
        await tauriQuitApp();
        return;
      }

      const url = await buildApiUrl("/api/app/shutdown");
      const res = await fetch(url, { method: "POST" });
      if (!res.ok) {
        throw new Error(`Shutdown request failed (${res.status})`);
      }
      setIsStopped(true);
      window.close();
    } catch (err) {
      setQuitError(
        err instanceof Error ? err.message : "Failed to shut down TeiPress."
      );
    }
  }, [hasUnsavedChanges]);

  useEffect(() => {
    if (!canQuit || isStopped) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "q") {
        e.preventDefault();
        void handleQuit();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [canQuit, isStopped, handleQuit]);

  if (isStopped) {
    return (
      <main className="tei-app-shell">
        <div className="tei-shutdown-notice" role="status">
          <h1 className="tei-app-title">TeiPress has stopped</h1>
          <p>
            The local TeiPress service shut down cleanly. You may now close this
            browser tab.
          </p>
        </div>
      </main>
    );
  }

  return (
    <main className="tei-app-shell">
      <header className="tei-app-header">
        <div className="tei-app-brand">
          <h1 className="tei-app-title">TeiPress</h1>
          <span className="tei-app-version" title="Application version">
            {APP_VERSION}
          </span>
          <span className="tei-app-subtitle">TEI XML Editor</span>
        </div>
        <div className="tei-header-actions">
          <div
            className="tei-theme-switcher"
            role="group"
            aria-label="Color theme"
          >
            {(["system", "light", "dark"] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                className={`tei-theme-btn ${theme === mode ? "is-active" : ""}`}
                aria-pressed={theme === mode}
                onClick={() => setTheme(mode)}
              >
                {mode === "system"
                  ? "Auto"
                  : mode === "light"
                    ? "Light"
                    : "Dark"}
              </button>
            ))}
          </div>
          {canQuit && (
            <button
              type="button"
              className="tei-quit-btn"
              onClick={() => void handleQuit()}
              title="Quit TeiPress and stop the local backend (Ctrl/Cmd+Q)"
            >
              Quit
            </button>
          )}
        </div>
      </header>
      {quitError && (
        <div role="alert" className="tei-error-banner">
          <span aria-hidden="true">⚠ </span>
          {quitError}
        </div>
      )}
      <TeiEditor onDirtyChange={setHasUnsavedChanges} />
    </main>
  );
}
