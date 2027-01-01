import {
  isTauriDesktop,
  tauriOpenTeiFile,
  tauriSaveExportFile,
  tauriSaveTeiFileAs,
  tauriWriteTeiFile,
} from "./tauriBridge";

interface WritableFileStream {
  write(data: string | Blob): Promise<void>;
  close(): Promise<void>;
}

export interface TeiFileHandle {
  readonly name: string;
  readonly tauriPath?: string;
  getFile?: () => Promise<File>;
  createWritable?: () => Promise<WritableFileStream>;
}

interface FilePickerAcceptType {
  description?: string;
  accept: Record<string, string[]>;
}

interface WindowWithFilePickers extends Window {
  showSaveFilePicker?: (options?: {
    suggestedName?: string;
    types?: FilePickerAcceptType[];
  }) => Promise<TeiFileHandle>;
  showOpenFilePicker?: (options?: {
    multiple?: boolean;
    types?: FilePickerAcceptType[];
  }) => Promise<TeiFileHandle[]>;
}

const TEI_FILE_TYPES: FilePickerAcceptType[] = [
  {
    description: "TEI XML Document",
    accept: {
      "application/xml": [".xml", ".tei.xml"],
    },
  },
];

export function formatXmlForFile(xml: string): string {
  const trimmed = xml.trim();
  if (trimmed.startsWith("<?xml")) {
    return `${trimmed}\n`;
  }
  return `<?xml version="1.0" encoding="UTF-8"?>\n${trimmed}\n`;
}

function ensureXmlExtension(name: string): string {
  const trimmed = name.trim() || "untitled.tei.xml";
  return /\.xml$/i.test(trimmed) ? trimmed : `${trimmed}.xml`;
}

function triggerBrowserDownload(content: string, fileName: string) {
  const blob = new Blob([content], { type: "application/xml;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export interface SaveTeiFileOptions {
  xml: string;
  fileName: string;
  existingHandle: TeiFileHandle | null;
  forceSaveAs?: boolean;
}

export interface SaveTeiFileResult {
  handle: TeiFileHandle | null;
  fileName: string;
  cancelled: boolean;
}

export async function saveTeiFile({
  xml,
  fileName,
  existingHandle,
  forceSaveAs = false,
}: SaveTeiFileOptions): Promise<SaveTeiFileResult> {
  const content = formatXmlForFile(xml);

  if (isTauriDesktop()) {
    if (!forceSaveAs && existingHandle?.tauriPath) {
      await tauriWriteTeiFile(existingHandle.tauriPath, content);
      return {
        handle: existingHandle,
        fileName: existingHandle.name,
        cancelled: false,
      };
    }

    const saved = await tauriSaveTeiFileAs(
      ensureXmlExtension(fileName),
      content
    );
    if (!saved) {
      return {
        handle: existingHandle,
        fileName,
        cancelled: true,
      };
    }
    return {
      handle: { name: saved.fileName, tauriPath: saved.path },
      fileName: saved.fileName,
      cancelled: false,
    };
  }

  const pickerWindow = window as WindowWithFilePickers;

  if (typeof pickerWindow.showSaveFilePicker === "function") {
    try {
      const handle =
        !forceSaveAs && existingHandle?.createWritable
          ? existingHandle
          : await pickerWindow.showSaveFilePicker({
              suggestedName: ensureXmlExtension(fileName),
              types: TEI_FILE_TYPES,
            });

      const writable = await handle.createWritable!();
      await writable.write(content);
      await writable.close();

      return {
        handle,
        fileName: handle.name,
        cancelled: false,
      };
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return { handle: existingHandle, fileName, cancelled: true };
      }
      throw err;
    }
  }

  // Fallback for browsers without File System Access API (e.g., Firefox/Safari)
  let targetName = ensureXmlExtension(fileName);
  if (forceSaveAs) {
    const prompted = window.prompt("Save TEI XML file as:", targetName);
    if (prompted === null) {
      return { handle: null, fileName, cancelled: true };
    }
    targetName = ensureXmlExtension(prompted);
  }

  triggerBrowserDownload(content, targetName);
  return {
    handle: null,
    fileName: targetName,
    cancelled: false,
  };
}

export interface OpenTeiFileResult {
  xml: string;
  fileName: string;
  handle: TeiFileHandle | null;
  cancelled: boolean;
}

export async function openTeiFile(): Promise<OpenTeiFileResult> {
  if (isTauriDesktop()) {
    const opened = await tauriOpenTeiFile();
    if (!opened) {
      return { xml: "", fileName: "", handle: null, cancelled: true };
    }
    return {
      xml: opened.content,
      fileName: opened.fileName,
      handle: { name: opened.fileName, tauriPath: opened.path },
      cancelled: false,
    };
  }

  const pickerWindow = window as WindowWithFilePickers;

  if (typeof pickerWindow.showOpenFilePicker === "function") {
    try {
      const [handle] = await pickerWindow.showOpenFilePicker({
        multiple: false,
        types: TEI_FILE_TYPES,
      });
      const file = await handle.getFile!();
      const xml = await file.text();
      return {
        xml,
        fileName: file.name,
        handle,
        cancelled: false,
      };
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return { xml: "", fileName: "", handle: null, cancelled: true };
      }
      throw err;
    }
  }

  // Fallback using a hidden file input
  return new Promise<OpenTeiFileResult>((resolve, reject) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".xml,application/xml,text/xml";

    input.addEventListener("change", async () => {
      const file = input.files?.[0];
      if (!file) {
        resolve({ xml: "", fileName: "", handle: null, cancelled: true });
        return;
      }
      try {
        const xml = await file.text();
        resolve({ xml, fileName: file.name, handle: null, cancelled: false });
      } catch (err) {
        reject(err);
      }
    });

    input.addEventListener("cancel", () => {
      resolve({ xml: "", fileName: "", handle: null, cancelled: true });
    });

    input.click();
  });
}

export interface SaveExportFileOptions {
  content: string;
  suggestedName: string;
  mimeType: string;
  filterName: string;
  extension: string;
}

export async function saveExportFile({
  content,
  suggestedName,
  mimeType,
  filterName,
  extension,
}: SaveExportFileOptions): Promise<string | null> {
  if (isTauriDesktop()) {
    const saved = await tauriSaveExportFile(
      suggestedName,
      filterName,
      extension,
      content
    );
    return saved ? saved.fileName : null;
  }

  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = suggestedName;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return suggestedName;
}

export function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}
