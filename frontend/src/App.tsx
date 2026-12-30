import { useEffect, useState } from "react";
import { TeiEditor } from "./TeiEditor";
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
      </header>
      <TeiEditor />
    </main>
  );
}
