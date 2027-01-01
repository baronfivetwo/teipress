# TeiPress

**TeiPress** is a scholarly [Text Encoding Initiative (TEI)](https://tei-c.org/) XML word processor and live RelaxNG schema validator built with **React + ProseMirror** on the frontend and **Spring Boot + Jing (Java 21)** on the backend.

It lets editors compose and annotate manuscripts in a clean, word-processor-style canvas while generating properly nested, schema-validated TEI P5 XML in real time.

![TeiPress desktop interface](Screenshot.png)

---

## Features

- **Full `<TEI>` & `<teiHeader>` Support**: Lossless `<teiHeader>` round-tripping on Open/Save plus a **Header Metadata** tab (`<titleStmt>`, `<author>`, `<editor>`, `<publicationStmt>`, `<sourceDesc>`, and a Raw XML mode that preserves untouched header sections).
- **Entity / Authority Manager (`<listPerson>`, `<listPlace>`, `<listOrg>`)**: Dedicated **Entities** tab with searchable `@ref` / `@who` autocomplete in the Tag Inspector, one-click Quick-Add, live reference counts, and manuscript-wide `xml:id` renaming.
- **Structured & Scholarly TEI Editing (ProseMirror)**
  - **Entities**: `<persName @ref>`, `<placeName @ref>`, `<orgName @ref>`, `<date @when>`
  - **Inline**: `<hi @rend>`, `<emph>`, `<foreign @xml:lang>`, `<term @ref @type>`, `<note @place @type>`, inline `<quote @source @type>`
  - **Editorial & Textual Criticism**: `<add @place>`, `<del @rend>`, `<unclear @reason @cert>`, `<gap/ @reason @quantity @unit>`, and dual-reading `<choice>` pairs (`<sic>`/`<corr>`, `<orig>`/`<reg>`, `<abbr>`/`<expan>`) with Tag Inspector editing & unwrap
  - **Milestones**: `<lb/ @n>` (with visual line breaks everywhere), `<pb/ @n @facs>`
  - **Structure**: `<p>`, `<head>`, block `<quote>`, `<lg @type>` / `<l>`, `<list @type>` / `<item>`, `<table>` / `<row @role>` / `<cell>` (row/column editing & header-row toggle), dramatic `<sp @who>` / `<speaker>`, and nested `<div @type>`
- **Hybrid RelaxNG Schema Validation & Jump-to-Error**: Offline bundled `tei_all.rng`, on-demand official TEI P5 schemas (`TEI Lite`, `TEI Bare`, `TEI SimplePrint`, `TEI Drama`, `TEI Manuscript Description`, etc., cached locally), and custom `.rng` / `.rnc` uploads via Spring Boot + Jing — with exact line/column underlining and click-to-jump error navigation.
- **Editing Speed & Ergonomics**:
  - **Quick-Tag Command Palette (`Ctrl/Cmd+K` or `Ctrl/Cmd+Shift+P`)** to search and apply any TEI tag or workspace action from the keyboard
  - **Right-to-Left (RTL) & Bidirectional Script Support**: Toolbar **`BiDi` / `LTR` / `RTL`** manuscript direction switcher, automatic per-block `dir="auto"` and `@xml:lang`-driven RTL isolation on `<text>`, `<div>`, `<p>`, and `<foreign>`, logical CSS mirroring, BiDi-safe syntax-highlighted XML preview, RTL auto-detection on ALTO/PAGE XML import, and RTL-aware HTML/Print PDF & XeLaTeX (`polyglossia`) exports
  - **Customizable Special-Character Virtual Keyboard (`Ω Chars` / `Ctrl/Cmd+.`)** with 13 built-in scholarly sets (*Medieval & Paleography*, *Polytonic Greek*, *Koine Greek*, *European Diacritics*, *Celtic*, *Medieval Celtic*, *Ogham*, *Hebrew (RTL)*, *Arabic (RTL)*, *Syriac / Aramaic (RTL)*, *Imperial Aramaic (RTL)*, *Semitic Transliteration*, *Editorial & Punctuation* including `RLM`/`LRM`/`FSI`/`PDI` BiDi marks), right-to-left (RTL) layout support, a Recent strip, a **Custom Keyboard Builder** (browse 18 Unicode blocks, extract unique glyphs from pasted sample text, clone presets, or add `U+XXXX` codepoints), and **eScriptorium-compatible** single & bulk custom keyboard JSON import/export
  - **Document Outline Navigator** sidebar for jumping across `<div>` sections and `<head>` titles
  - **Syntax-Highlighted, Collapsible, Resizable Side-by-Side & Editable XML Pane** with line numbers, error markers, and two-way **Apply XML** editing
  - **Auto-Save Draft Recovery** snapshots with one-click restore after unexpected reloads
- **Digital Humanities Power Features**:
  - **Side-by-Side Facsimile Viewer (`<pb facs="…"/>`)**: View local manuscript page scans, direct image URLs, or **IIIF Presentation v2/v3 manifests** with zoom/rotate controls and `<pb/>` page-break linking
  - **Import & Export Pipelines**: Import Plain Text (`.txt`), Markdown (`.md`), **LaTeX (`.tex`)** (including `polyglossia` RTL round-trips), Word (`.docx`), **ALTO XML**, **PAGE XML**, and multi-page **eScriptorium / Transkribus `.zip` exports** (auto-linking bundled folio scans to the Facsimile Viewer) into valid TEI P5; export/preview typeset **Reading View HTML (with Print/PDF CSS)**, **Markdown (`.md`)**, and **LaTeX (`.tex`)**
  - **Live Document & Tag Statistics**: Real-time word/character/reading-time counts, structural counts, entity coverage, and per-tag annotation breakdown
- **Accessible Academic UI & Offline Desktop Polish**:
  - Color-blind-friendly Okabe–Ito semantic palette, distinct non-color border/strikethrough/dashed patterns, and toggleable inline **Tag labels**
  - **Self-hosted offline fonts** (*Source Serif 4*, *Inter*, and *JetBrains Mono*) in **Dark Academic Study (Archival Espresso)** and **Classical Folio** light mode (`Auto` / `Light` / `Dark`) with a fixed `120ch` reading measure
  - **Self-Contained Desktop App (Tauri v2)**: Native OS WebView (WebKitGTK / WebView2 / WKWebView), native Open/Save/Export dialogs, embedded `jlink` Java 21 + Spring Boot backend, and clean **`Quit` (`Ctrl/Cmd+Q`)** shutdown with unsaved-changes protection.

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
| `Ctrl/Cmd + K` / `Ctrl/Cmd + Shift + P` | Open Quick-Tag Command Palette |
| `Ctrl/Cmd + O` | Open TEI XML file |
| `Ctrl/Cmd + S` | Save current TEI XML file |
| `Ctrl/Cmd + Shift + S` | Save As… |
| `Ctrl/Cmd + Q` | Quit TeiPress (desktop mode) |
| `Ctrl/Cmd + Z` | Undo |
| `Ctrl/Cmd + Y` / `Ctrl/Cmd + Shift + Z` | Redo |
| `Ctrl/Cmd + I` | Toggle `<hi rend="italic">` |
| `Ctrl/Cmd + B` | Toggle `<hi rend="bold">` |
| `Shift + Enter` *(or `Enter` in table `<cell>`)* | Insert `<lb/>` line break milestone |

---

## Project Structure

```text
.
├── frontend/                         # React + TypeScript + ProseMirror UI
│   ├── public/                       # App favicon & static assets
│   └── src/
│       ├── TeiSchema.ts              # ProseMirror schema, XML parser, serializer & line map
│       ├── teiTagRegistry.ts         # Data-driven TEI tag & attribute definitions
│       ├── TeiEditor.tsx             # Main editor, file workflows, layout & draft recovery
│       ├── TeiToolbar.tsx            # File bar, tabs, breadcrumb & tag palette
│       ├── TeiAttributeInspector.tsx # Context-aware attribute editor & @ref/@who autocomplete
│       ├── TeiHeaderEditor.tsx       # <teiHeader> Metadata form & raw XML editor
│       ├── TeiAuthorityManager.tsx   # <listPerson>, <listPlace>, <listOrg> manager
│       ├── TeiSchemaBar.tsx          # Hybrid bundled / official / custom RelaxNG selector
│       ├── TeiOutlineSidebar.tsx     # Collapsible <div>/<head> document outline navigator
│       ├── TeiCommandPalette.tsx     # Ctrl/Cmd+K quick-tag & workspace command palette
│       ├── TeiXmlPane.tsx            # Syntax-highlighted, collapsible, editable XML pane
│       ├── TeiFacsimilePane.tsx      # Side-by-side local image & IIIF facsimile viewer
│       ├── TeiExportModal.tsx        # Reading View HTML / Print-PDF, Markdown & LaTeX export
│       ├── TeiStatsModal.tsx         # Live document & per-tag annotation statistics
│       ├── tauriBridge.ts            # Tauri v2 desktop IPC & backend URL resolver
│       └── fileUtils.ts              # Native Tauri file dialogs & browser fallback I/O
├── src-tauri/                        # Tauri v2 Rust desktop shell
│   ├── Cargo.toml                    # Rust dependencies (tauri v2 + dialog plugin)
│   ├── tauri.conf.json               # Window, bundle, icons & embedded backend config
│   ├── capabilities/default.json     # Tauri v2 window permissions
│   └── src/lib.rs                    # Managed Spring Boot sidecar lifecycle & native dialogs
├── packaging/
│   ├── linux/teipress.png            # Linux desktop launcher icon (256x256 PNG)
│   ├── windows/teipress.ico          # Windows installer & shortcut icon (multi-size ICO)
│   └── macos/teipress.icns           # macOS app bundle icon (ICNS)
├── src/main/java/com/hds/teieditor/
│   ├── TeiEditorApplication.java     # Entrypoint & desktop port fallback
│   ├── config/BrowserLauncher.java   # Auto-launch browser fallback (JAR/jpackage mode)
│   ├── controller/                   # REST endpoints (/api/validate, /api/schemas, /api/convert, /api/app)
│   └── service/                      # Jing RelaxNG validator & TEI import/export/IIIF conversion
├── src/main/resources/schemas/
│   └── tei_all.rng                   # Bundled TEI P5 RelaxNG schema
└── pom.xml                           # Maven build, frontend bundling & jlink/jpackage profiles
```

---

## License

TeiPress is released under the **MIT License** — see `LICENSE` for details.

### Third-Party Notices
- **TEI P5 Schema (`tei_all.rng`)**: TEI Consortium, dual-licensed under BSD-2-Clause / CC-BY.
- **Jing RelaxNG Validator**: BSD-3-Clause.
- **Bundled OpenJDK Runtime** (in desktop distributions): GPLv2 with Classpath Exception.
