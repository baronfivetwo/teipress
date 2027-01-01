# TeiPress

**TeiPress** is a scholarly [Text Encoding Initiative (TEI)](https://tei-c.org/) XML word processor and live RelaxNG schema validator built with **React + ProseMirror** on the frontend and **Spring Boot + Jing (Java 21)** on the backend.

It lets editors compose and annotate manuscripts in a clean, word-processor-style canvas while generating properly nested, schema-validated TEI P5 XML in real time.

---

## Features

- **Structured TEI Editing (ProseMirror)**
  - **Entities**: `<persName @ref>`, `<placeName @ref>`, `<orgName @ref>`, `<date @when>`
  - **Inline & Editorial**: `<hi @rend>`, `<emph>`, `<foreign @xml:lang>`, `<term @ref @type>`, `<note @place @type>`
  - **Milestones**: `<lb/ @n>`, `<pb/ @n @facs>`
  - **Structure**: `<p>`, `<head>`, `<quote>`, `<lg @type>` / `<l>`, nested `<div @type>` (with curated TEI type dropdowns and custom values)
- **Live TEI P5 Validation**: Debounced validation against `tei_all.rng` via Spring Boot + Jing (`POST /api/validate`), with inline error highlighting and status reporting.
- **Context-Aware Tag Inspector & Breadcrumb**: Click any tagged span, milestone, or breadcrumb element to inspect/edit attributes or remove tags cleanly without re-selecting text.
- **Word-Processor File Workflows**: Open, Save, Save As, and Close TEI `.xml` files using the browser File System Access API (with automatic download/upload fallback on unsupported browsers) and unsaved-changes protection.
- **Academic Typography & Themes**: Typeset with *Source Serif 4*, *Inter*, and *JetBrains Mono* in **Dark Academic Study (Archival Espresso)** dark mode and **Classical Folio** light mode (`Auto` / `Light` / `Dark`), plus selectable word-wrap widths (`80ch`, `100ch`, `120ch`, `150ch`, `Full`).
- **Self-Contained Desktop App (Tauri v2)**: Opens in its own native desktop window (OS WebView — WebKitGTK on Linux, WebView2 on Windows, WKWebView on macOS) with native Open/Save dialogs and an embedded Spring Boot + trimmed Java 21 runtime that launches and shuts down automatically with the window.

---

## Tech Stack

- **Desktop Shell**: Tauri v2 (Rust) + native OS WebView & file dialogs
- **Frontend**: React 19, TypeScript, Vite, ProseMirror
- **Backend**: Java 21, Spring Boot 4, Jing RelaxNG Validator (`org.relaxng:jing`), TEI P5 (`tei_all.rng`)
- **Packaging**: Maven (`jlink`), Tauri v2 bundler (`.deb`, `.msi`, `.dmg`)

---

## Prerequisites

- **Java 21 JDK** (full JDK with `javac` and `jlink` — e.g., `sudo apt install openjdk-21-jdk` on Debian/Ubuntu, or Eclipse Temurin 21 on Windows/macOS)
- **Node.js 20.19+ or 22+**
- **Rust toolchain (`rustc` / `cargo`)** *(for building or running the Tauri desktop window)* — install via [rustup.rs](https://rustup.rs/)
- **OS-specific Tauri libraries**:
  - **Linux (Debian/Ubuntu)**:
    ```bash
    sudo apt-get update && sudo apt-get install -y \
      libwebkit2gtk-4.1-dev libgtk-3-dev libayatana-appindicator3-dev \
      librsvg2-dev libxdo-dev libssl-dev patchelf build-essential pkg-config
    ```
  - **Windows**: WebView2 (preinstalled on Windows 10/11) and Microsoft C++ Build Tools
  - **macOS**: Xcode Command Line Tools (`xcode-select --install`)

---

## Local Development

### Option A: Browser Dev Mode (Fastest UI iteration)
Run the backend and frontend dev servers in two terminals:

```bash
# Terminal 1: Start Spring Boot validation service (http://localhost:8080)
./mvnw spring-boot:run -DskipFrontend=true

# Terminal 2: Start Vite React dev server (http://localhost:5173, proxies /api -> :8080)
cd frontend
npm install
npm run dev
```

### Option B: Embedded Tauri Desktop Window (Dev Mode)
With Spring Boot running in Terminal 1 (or after building `target/teipress.jar`), launch the native Tauri window from the repo root:

```bash
npx @tauri-apps/cli@2 dev
```
*(In debug mode, Tauri automatically reuses a running Spring Boot server on `http://127.0.0.1:8080`, or launches `target/teipress.jar` if none is running.)*

Run frontend typecheck, build, and lint checks:

```bash
cd frontend
npm run build
npm run lint
```

---

## Building & Packaging

Tauri bundles the compiled React frontend, the Spring Boot validation backend, and a trimmed Java 21 runtime (`jlink`) into native installers so end users do **not** need Java, Node.js, or an external browser.

### 1. Stage the Backend + Trimmed JRE (`-Ptauri-backend`)
Run this step before any `tauri build` command (must be run on the target OS so `jlink` builds a native JRE):

```bash
# Linux / macOS
./mvnw clean verify -Ptauri-backend -DskipFrontend=true -Drevision=1.0.0

# Windows
mvnw.cmd clean verify -Ptauri-backend -DskipFrontend=true -Drevision=1.0.0
```

### 2. Build Native Tauri Installers
```bash
# Linux .deb  -> src-tauri/target/release/bundle/deb/*.deb
VITE_APP_VERSION=1.0.0 npx @tauri-apps/cli@2 build --bundles deb --config '{"version":"1.0.0"}'

# Windows .msi -> src-tauri/target/release/bundle/msi/*.msi
npx @tauri-apps/cli@2 build --bundles msi --config "{\"version\":\"1.0.0\"}"

# macOS .dmg  -> src-tauri/target/release/bundle/dmg/*.dmg
VITE_APP_VERSION=1.0.0 npx @tauri-apps/cli@2 build --bundles dmg --config '{"version":"1.0.0"}'
```

### 3. Unified Executable Fat JAR (Headless / External Browser Fallback)
Bundles the compiled React frontend into Spring Boot's static resources:

```bash
./mvnw clean package
java -jar target/teipress.jar -Dtei.browser.auto-open=true
```
*(Legacy `jpackage` profiles `-Pdist`, `-Pdist-deb`, `-Pdist-msi`, and `-Pdist-dmg` also remain available in `pom.xml`.)*

---

## Keyboard Shortcuts

| Shortcut | Action |
| :--- | :--- |
| `Ctrl/Cmd + O` | Open TEI XML file |
| `Ctrl/Cmd + S` | Save current TEI XML file |
| `Ctrl/Cmd + Shift + S` | Save As… |
| `Ctrl/Cmd + Z` | Undo |
| `Ctrl/Cmd + Y` / `Ctrl/Cmd + Shift + Z` | Redo |
| `Ctrl/Cmd + I` | Toggle `<hi rend="italic">` |
| `Ctrl/Cmd + B` | Toggle `<hi rend="bold">` |
| `Shift + Enter` | Insert `<lb/>` line break milestone |

---

## Project Structure

```text
.
├── frontend/                       # React + TypeScript + ProseMirror UI
│   ├── public/                     # App favicon & static assets
│   └── src/
│       ├── TeiSchema.ts            # ProseMirror schema, XML parser & nested serializer
│       ├── teiTagRegistry.ts       # Data-driven TEI tag & attribute definitions
│       ├── TeiEditor.tsx           # Main editor, file workflows & validation integration
│       ├── TeiToolbar.tsx          # File bar, breadcrumb & schema-aware tag palette
│       ├── TeiAttributeInspector.tsx # Live attribute editor panel
│       ├── tauriBridge.ts          # Tauri v2 desktop IPC & backend URL resolver
│       └── fileUtils.ts            # Native Tauri file dialogs & browser fallback I/O
├── src-tauri/                      # Tauri v2 Rust desktop shell
│   ├── Cargo.toml                  # Rust dependencies (tauri v2 + dialog plugin)
│   ├── tauri.conf.json             # Window, bundle, icons & embedded backend config
│   ├── capabilities/default.json   # Tauri v2 window permissions
│   └── src/lib.rs                  # Managed Spring Boot sidecar lifecycle & file I/O
├── packaging/
│   ├── linux/teipress.png          # Linux desktop launcher icon (256x256 PNG)
│   ├── windows/teipress.ico        # Windows installer & shortcut icon (multi-size ICO)
│   └── macos/teipress.icns         # macOS app bundle icon (ICNS)
├── src/main/java/com/hds/teieditor/
│   ├── TeiEditorApplication.java   # Entrypoint & desktop port fallback
│   ├── config/BrowserLauncher.java # Auto-launch browser on startup
│   ├── controller/                 # REST validation endpoint (/api/validate)
│   └── service/                    # Jing RelaxNG schema validation service
├── src/main/resources/schemas/
│   └── tei_all.rng                 # TEI P5 RelaxNG schema
└── pom.xml                         # Maven build, frontend bundling, jlink & jpackage profiles
```

---

## License

TeiPress is released under the **MIT License** — see `LICENSE` for details.

### Third-Party Notices
- **TEI P5 Schema (`tei_all.rng`)**: TEI Consortium, dual-licensed under BSD-2-Clause / CC-BY.
- **Jing RelaxNG Validator**: BSD-3-Clause.
- **Bundled OpenJDK Runtime** (in `jpackage` distributions): GPLv2 with Classpath Exception.
