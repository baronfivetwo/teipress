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
- **Self-Contained Distribution**: Packages the React frontend, Spring Boot backend, and a trimmed Java 21 runtime (`jlink` + `jpackage`) into native installers for Linux, Windows, and macOS that auto-launch in your browser.

---

## Tech Stack

- **Frontend**: React 19, TypeScript, Vite, ProseMirror
- **Backend**: Java 21, Spring Boot 4, Jing RelaxNG Validator (`org.relaxng:jing`), TEI P5 (`tei_all.rng`)
- **Packaging**: Maven, `frontend-maven-plugin`, JDK 21 `jlink` & `jpackage`

---

## Prerequisites

- **Java 21 JDK** (full JDK with `javac`, `jlink`, and `jpackage` — e.g., `sudo apt install openjdk-21-jdk` on Debian/Ubuntu, or Eclipse Temurin 21 on Windows/macOS)
- **Node.js 20.19+ or 22+** *(only required for standalone frontend dev; Maven builds manage Node automatically)*
- **OS-specific installer tools** *(only needed when building native installers via `jpackage`, which must run on the target OS)*:
  - **Linux (`.deb`)**: `dpkg-deb`, `fakeroot`, `binutils`
  - **Windows (`.msi`)**: [WiX Toolset](https://wixtoolset.org/) (v3.11+ / preinstalled on GitHub Actions `windows-latest`)
  - **macOS (`.dmg`)**: Built-in macOS tools (`hdiutil` / Xcode Command Line Tools)

---

## Local Development

Run the backend and frontend dev servers in two terminals:

```bash
# Terminal 1: Start Spring Boot validation service (http://localhost:8080)
./mvnw spring-boot:run

# Terminal 2: Start Vite React dev server (http://localhost:5173, proxies /api -> :8080)
cd frontend
npm install
npm run dev
```

Run frontend typecheck, build, and lint checks:

```bash
cd frontend
npm run build
npm run lint
```

---

## Building & Packaging

All `jpackage` profiles bundle the compiled React frontend, Spring Boot backend, and a trimmed Java 21 runtime (`jlink`) so end users do **not** need Java or Node.js installed. Override the release version on any build with `-Drevision=1.2.0 -Djpackage.appVersion=1.2.0` (the `jpackage` version must be numeric `MAJOR.MINOR.PATCH` with `MAJOR >= 1` for macOS/Windows; `revision` is automatically injected into both Spring Boot `build-info` and the TeiPress UI version badge).

### 1. Unified Executable Fat JAR (Cross-Platform)
Bundles the compiled React frontend into Spring Boot's static resources:

```bash
./mvnw clean package
java -jar target/teipress.jar -Dtei.browser.auto-open=true
```
*(Pass `-DskipFrontend=true` to skip the npm build during Java-only changes.)*

### 2. Portable App Image (`-Pdist`, Current OS)
Produces an unpackaged self-contained app directory without requiring OS installer tools:

```bash
./mvnw clean verify -Pdist
# Output: target/dist/TeiPress/
```

### 3. Linux Debian / Ubuntu `.deb` Installer (`-Pdist-deb`)
Run on Linux (Debian/Ubuntu):

```bash
./mvnw clean verify -Pdist-deb
sudo apt install ./target/dist/teipress_1.0.0-1_amd64.deb
```

After installation, launch **TeiPress** from your desktop Applications menu (**Office** / **Education**) or from a terminal via `/opt/teipress/bin/TeiPress`.

To uninstall:

```bash
sudo apt remove teipress
```

### 4. Windows `.msi` Installer (`-Pdist-msi`)
Run on Windows (with **JDK 21** and **WiX Toolset** installed):

```cmd
mvnw.cmd clean verify -Pdist-msi
```

- **Output**: `target\dist\TeiPress-1.0.0.msi`
- Double-click the `.msi` to run the Windows installer wizard (includes installation directory chooser, Start Menu entry, Desktop shortcut, and a fixed upgrade UUID so future versions upgrade cleanly in-place).
- Once installed, launch **TeiPress** from the **Start Menu** or **Desktop** shortcut, and uninstall anytime via **Settings → Apps → Installed apps**.

### 5. macOS `.dmg` Disk Image (`-Pdist-dmg`)
Run on macOS (Apple Silicon produces an `arm64` bundle; Intel produces `x64`):

```bash
./mvnw clean verify -Pdist-dmg
```

- **Output**: `target/dist/TeiPress-1.0.0.dmg`
- Open the `.dmg` and drag **TeiPress.app** into **Applications**, then launch from **Applications**, **Launchpad**, or **Spotlight**.
- *Note for unsigned personal/internal builds*: On first launch, macOS Gatekeeper may block an unsigned app. Approve it once via **System Settings → Privacy & Security → Open Anyway**, or run:
  ```bash
  xattr -cr /Applications/TeiPress.app
  ```
- *(For public Mac distribution without Gatekeeper prompts, sign with an Apple Developer ID using `--mac-sign` and notarize with `xcrun notarytool`.)*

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
│       └── fileUtils.ts            # File System Access API & browser fallback I/O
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
