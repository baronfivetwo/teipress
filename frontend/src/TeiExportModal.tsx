import { useEffect, useRef, useState } from "react";
import { buildApiUrl } from "./tauriBridge";
import { saveExportFile } from "./fileUtils";

export type ExportFormat = "html" | "markdown" | "latex";

interface ExportResult {
  content: string;
  mimeType: string;
  extension: string;
}

interface TeiExportModalProps {
  xml: string;
  fileName: string;
  onClose: () => void;
}

const FORMAT_META: Record<
  ExportFormat,
  { label: string; filterName: string; ext: string; extBare: string }
> = {
  html: {
    label: "Reading View (HTML / Print PDF)",
    filterName: "HTML Document",
    ext: ".html",
    extBare: "html",
  },
  markdown: {
    label: "Markdown (.md)",
    filterName: "Markdown",
    ext: ".md",
    extBare: "md",
  },
  latex: {
    label: "LaTeX (.tex)",
    filterName: "LaTeX Document",
    ext: ".tex",
    extBare: "tex",
  },
};

function stemFileName(fileName: string): string {
  return fileName
    .replace(/\.tei\.xml$/i, "")
    .replace(/\.xml$/i, "")
    .trim() || "manuscript";
}

export function TeiExportModal({
  xml,
  fileName,
  onClose,
}: TeiExportModalProps) {
  const [format, setFormat] = useState<ExportFormat>("html");
  const [cache, setCache] = useState<Partial<Record<ExportFormat, ExportResult>>>(
    {}
  );
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);

  const cachedResult = cache[format] ?? null;

  useEffect(() => {
    if (cachedResult) return;
    let active = true;
    const controller = new AbortController();

    buildApiUrl("/api/convert/export")
      .then((url) =>
        fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ xml, format }),
          signal: controller.signal,
        })
      )
      .then(async (res) => {
        if (!res.ok) {
          let msg = `Export failed (${res.status})`;
          try {
            const body = (await res.json()) as { message?: string };
            if (body?.message) msg = body.message;
          } catch {
            // Keep fallback
          }
          throw new Error(msg);
        }
        return (await res.json()) as ExportResult;
      })
      .then((data) => {
        if (!active) return;
        setError(null);
        setCache((prev) => ({ ...prev, [format]: data }));
      })
      .catch((err) => {
        if (!active || (err as Error).name === "AbortError") return;
        setError(err instanceof Error ? err.message : "Export failed.");
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [xml, format, cachedResult]);

  const meta = FORMAT_META[format];
  const isLoading = !cachedResult && !error;

  const handleDownload = async () => {
    if (!cachedResult) return;
    setSaveMessage(null);
    try {
      const suggested = `${stemFileName(fileName)}${meta.ext}`;
      const savedName = await saveExportFile({
        content: cachedResult.content,
        suggestedName: suggested,
        mimeType: cachedResult.mimeType,
        filterName: meta.filterName,
        extension: meta.extBare,
      });
      if (savedName) {
        setSaveMessage(`Saved ${savedName}`);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to save exported file."
      );
    }
  };

  const handleCopy = async () => {
    if (!cachedResult) return;
    try {
      await navigator.clipboard.writeText(cachedResult.content);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handlePrint = () => {
    iframeRef.current?.contentWindow?.focus();
    iframeRef.current?.contentWindow?.print();
  };

  return (
    <div
      className="tei-modal-backdrop"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="tei-modal tei-export-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Export & Reading View"
      >
        <div className="tei-modal-header">
          <h2 className="tei-modal-title">Export &amp; Reading View</h2>
          <button
            type="button"
            className="tei-outline-close"
            onClick={onClose}
            aria-label="Close export modal"
          >
            ×
          </button>
        </div>

        <div className="tei-export-toolbar">
          <div className="tei-entity-tabs" role="tablist" aria-label="Export format">
            {(["html", "markdown", "latex"] as const).map((fmt) => (
              <button
                key={fmt}
                type="button"
                role="tab"
                aria-selected={format === fmt}
                className={`tei-entity-tab ${format === fmt ? "is-active" : ""}`}
                onClick={() => {
                  setFormat(fmt);
                  setError(null);
                  setSaveMessage(null);
                }}
              >
                {FORMAT_META[fmt].label}
              </button>
            ))}
          </div>

          <div className="tei-export-actions">
            {format === "html" && (
              <button
                type="button"
                className="tei-file-btn"
                disabled={!cachedResult}
                onClick={handlePrint}
                title="Open print dialog to print or save as PDF"
              >
                Print / PDF…
              </button>
            )}
            <button
              type="button"
              className="tei-file-btn"
              disabled={!cachedResult}
              onClick={() => void handleCopy()}
            >
              {copied ? "✓ Copied" : "Copy"}
            </button>
            <button
              type="button"
              className="tei-file-btn tei-file-btn-primary"
              disabled={!cachedResult}
              onClick={() => void handleDownload()}
            >
              Save {meta.ext}…
            </button>
          </div>
        </div>

        {saveMessage && (
          <div className="tei-export-status">✓ {saveMessage}</div>
        )}

        {error && (
          <div role="alert" className="tei-error-banner">
            <span aria-hidden="true">⚠ </span>
            {error}
          </div>
        )}

        <div className="tei-export-preview-body">
          {isLoading && (
            <div className="tei-export-loading">Generating {meta.label}…</div>
          )}

          {cachedResult && format === "html" && (
            <iframe
              ref={iframeRef}
              title="Scholarly Reading View Preview"
              srcDoc={cachedResult.content}
              className="tei-export-iframe"
            />
          )}

          {cachedResult && format !== "html" && (
            <pre className="tei-export-code">
              <code>{cachedResult.content}</code>
            </pre>
          )}
        </div>
      </div>
    </div>
  );
}
