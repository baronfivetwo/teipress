import { useEffect, useRef, useState } from "react";
import { buildApiUrl } from "./tauriBridge";

export interface FacsimilePage {
  id: string;
  label: string;
  imageUrl: string;
  facsRef: string;
  isObjectUrl?: boolean;
}

interface IiifManifestResponse {
  title: string;
  pages: { id: string; label: string; imageUrl: string }[];
}

interface TeiFacsimilePaneProps {
  initialPages?: FacsimilePage[];
  initialSourceTitle?: string | null;
  canInsertPb: boolean;
  selectedPbPos: number | null;
  activePbFacs: string | null;
  onInsertPb: (n: string, facs: string) => void;
  onLinkSelectedPb: (pos: number, facs: string) => void;
  onClose: () => void;
}

function looksLikeDirectImageUrl(url: string): boolean {
  const lower = url.toLowerCase().split("?")[0];
  return (
    /\.(png|jpe?g|webp|gif|svg|avif|bmp)$/.test(lower) ||
    lower.includes("/full/")
  );
}

function slugifyFileName(name: string): string {
  const stem = name.replace(/\.[^.]+$/, "");
  const slug = stem
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || "page";
}

export function TeiFacsimilePane({
  initialPages,
  initialSourceTitle,
  canInsertPb,
  selectedPbPos,
  activePbFacs,
  onInsertPb,
  onLinkSelectedPb,
  onClose,
}: TeiFacsimilePaneProps) {
  const [pages, setPages] = useState<FacsimilePage[]>(() => initialPages ?? []);
  const [manualPageIndex, setManualPageIndex] = useState(0);
  const [syncedFacsOverride, setSyncedFacsOverride] = useState<string | null>(
    null
  );
  const [sourceTitle, setSourceTitle] = useState<string | null>(
    () => initialSourceTitle ?? null
  );
  const [urlInput, setUrlInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [zoom, setZoom] = useState(100);
  const [rotation, setRotation] = useState(0);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const objectUrlsRef = useRef<string[]>([]);

  useEffect(() => {
    const urls = objectUrlsRef.current;
    return () => {
      for (const u of urls) {
        URL.revokeObjectURL(u);
      }
    };
  }, []);

  // If the user clicked a <pb facs="…"/> in the manuscript that matches a loaded page,
  // follow it automatically unless the user manually navigated away for that same facs value.
  const matchedPbIndex =
    activePbFacs && activePbFacs !== syncedFacsOverride
      ? pages.findIndex(
          (p) =>
            p.facsRef === activePbFacs ||
            p.imageUrl === activePbFacs ||
            p.id === activePbFacs
        )
      : -1;

  const activeIndex =
    matchedPbIndex >= 0
      ? matchedPbIndex
      : Math.min(manualPageIndex, Math.max(pages.length - 1, 0));
  const currentPage = pages[activeIndex] ?? null;

  const goToIndex = (nextIdx: number) => {
    setManualPageIndex(nextIdx);
    if (activePbFacs) {
      setSyncedFacsOverride(activePbFacs);
    }
  };

  const handleLoadLocalFiles = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setError(null);
    const sorted = Array.from(fileList).sort((a, b) =>
      a.name.localeCompare(b.name, undefined, { numeric: true })
    );
    const loaded: FacsimilePage[] = sorted.map((file, idx) => {
      const objectUrl = URL.createObjectURL(file);
      objectUrlsRef.current.push(objectUrl);
      const slug = slugifyFileName(file.name);
      return {
        id: `local-${slug}-${idx}`,
        label: file.name,
        imageUrl: objectUrl,
        facsRef: `#${slug}`,
        isObjectUrl: true,
      };
    });
    setPages(loaded);
    setManualPageIndex(0);
    setSyncedFacsOverride(null);
    setSourceTitle(
      loaded.length === 1 ? loaded[0].label : `${loaded.length} local scans`
    );
    setZoom(100);
    setRotation(0);
  };

  const loadFromUrl = async (rawUrl: string) => {
    const trimmed = rawUrl.trim();
    if (!trimmed) return;

    setError(null);
    if (looksLikeDirectImageUrl(trimmed)) {
      const label = trimmed.split("/").pop()?.split("?")[0] || "Page 1";
      setPages([
        {
          id: trimmed,
          label,
          imageUrl: trimmed,
          facsRef: trimmed,
        },
      ]);
      setManualPageIndex(0);
      setSyncedFacsOverride(null);
      setSourceTitle(label);
      setZoom(100);
      setRotation(0);
      return;
    }

    setIsLoading(true);
    try {
      const apiUrl = await buildApiUrl(
        `/api/convert/iiif-manifest?url=${encodeURIComponent(trimmed)}`
      );
      const res = await fetch(apiUrl);
      if (!res.ok) {
        let msg = `Failed to load IIIF manifest (${res.status})`;
        try {
          const body = (await res.json()) as { message?: string };
          if (body?.message) msg = body.message;
        } catch {
          // Keep status fallback
        }
        throw new Error(msg);
      }
      const manifest = (await res.json()) as IiifManifestResponse;
      const mapped: FacsimilePage[] = manifest.pages.map((p) => ({
        id: p.id,
        label: p.label,
        imageUrl: p.imageUrl,
        facsRef: p.imageUrl,
      }));
      setPages(mapped);
      setManualPageIndex(0);
      setSyncedFacsOverride(null);
      setSourceTitle(manifest.title || "IIIF Manuscript");
      setZoom(100);
      setRotation(0);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load facsimile URL."
      );
    } finally {
      setIsLoading(false);
    }
  };

  const unlinkedRemotePbUrl =
    activePbFacs &&
    /^https?:\/\//i.test(activePbFacs) &&
    matchedPbIndex === -1
      ? activePbFacs
      : null;

  return (
    <section
      className="tei-facsimile-pane"
      aria-label="Facsimile Manuscript Viewer"
    >
      <div className="tei-facsimile-header">
        <div className="tei-facsimile-title-wrap">
          <span className="tei-inspector-title">Facsimile Viewer</span>
          {sourceTitle && (
            <span className="tei-facsimile-source" title={sourceTitle}>
              {sourceTitle}
            </span>
          )}
        </div>
        <button
          type="button"
          className="tei-outline-close"
          onClick={onClose}
          aria-label="Close facsimile viewer"
          title="Close facsimile viewer"
        >
          ×
        </button>
      </div>

      <div className="tei-facsimile-loaders">
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          multiple
          hidden
          onChange={(e) => {
            handleLoadLocalFiles(e.target.files);
            e.target.value = "";
          }}
        />
        <button
          type="button"
          className="tei-file-btn"
          onClick={() => fileInputRef.current?.click()}
          title="Load one or more local manuscript page images"
        >
          Open Image(s)…
        </button>
        <form
          className="tei-facsimile-url-form"
          onSubmit={(e) => {
            e.preventDefault();
            void loadFromUrl(urlInput);
          }}
        >
          <input
            type="url"
            className="tei-inspector-input"
            placeholder="Image URL or IIIF manifest URL…"
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            aria-label="Image or IIIF manifest URL"
          />
          <button
            type="submit"
            className="tei-file-btn"
            disabled={isLoading || !urlInput.trim()}
          >
            {isLoading ? "Loading…" : "Load"}
          </button>
        </form>
      </div>

      {unlinkedRemotePbUrl && (
        <div className="tei-facsimile-sync-bar">
          <span>
            Selected <code>&lt;pb facs=&quot;…&quot;/&gt;</code> links to a remote image.
          </span>
          <button
            type="button"
            className="tei-inspector-action"
            onClick={() => {
              setUrlInput(unlinkedRemotePbUrl);
              void loadFromUrl(unlinkedRemotePbUrl);
            }}
          >
            Load Linked Page
          </button>
        </div>
      )}

      {error && (
        <div role="alert" className="tei-error-banner">
          <span aria-hidden="true">⚠ </span>
          {error}
        </div>
      )}

      {currentPage ? (
        <>
          <div className="tei-facsimile-controls">
            {pages.length > 1 && (
              <div className="tei-facsimile-nav">
                <button
                  type="button"
                  className="tei-inspector-action"
                  disabled={activeIndex <= 0}
                  onClick={() => goToIndex(Math.max(0, activeIndex - 1))}
                  title="Previous page"
                >
                  ◀
                </button>
                <select
                  className="tei-schema-select"
                  value={activeIndex}
                  aria-label="Select facsimile page"
                  onChange={(e) => goToIndex(Number(e.target.value))}
                >
                  {pages.map((p, idx) => (
                    <option key={p.id} value={idx}>
                      {idx + 1}/{pages.length}: {p.label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="tei-inspector-action"
                  disabled={activeIndex >= pages.length - 1}
                  onClick={() =>
                    goToIndex(Math.min(pages.length - 1, activeIndex + 1))
                  }
                  title="Next page"
                >
                  ▶
                </button>
              </div>
            )}

            <div className="tei-facsimile-zoom">
              <button
                type="button"
                className="tei-inspector-action"
                onClick={() => setZoom((z) => Math.max(40, z - 20))}
                title="Zoom out"
              >
                −
              </button>
              <button
                type="button"
                className="tei-inspector-action"
                onClick={() => {
                  setZoom(100);
                  setRotation(0);
                }}
                title="Reset zoom and rotation"
              >
                {zoom}%
              </button>
              <button
                type="button"
                className="tei-inspector-action"
                onClick={() => setZoom((z) => Math.min(300, z + 20))}
                title="Zoom in"
              >
                +
              </button>
              <button
                type="button"
                className="tei-inspector-action"
                onClick={() => setRotation((r) => (r + 90) % 360)}
                title="Rotate 90° clockwise"
              >
                ↻
              </button>
            </div>

            <div className="tei-facsimile-pb-actions">
              {selectedPbPos !== null ? (
                <button
                  type="button"
                  className="tei-file-btn tei-file-btn-primary"
                  onClick={() =>
                    onLinkSelectedPb(selectedPbPos, currentPage.facsRef)
                  }
                  title={`Set @facs="${currentPage.facsRef}" on selected <pb/>`}
                >
                  Link selected &lt;pb/&gt;
                </button>
              ) : (
                <button
                  type="button"
                  className="tei-file-btn"
                  disabled={!canInsertPb}
                  onClick={() =>
                    onInsertPb(String(activeIndex + 1), currentPage.facsRef)
                  }
                  title={`Insert <pb n="${activeIndex + 1}" facs="${currentPage.facsRef}"/> at cursor`}
                >
                  + &lt;pb facs=&quot;…&quot;/&gt;
                </button>
              )}
            </div>
          </div>

          <div className="tei-facsimile-viewport">
            <img
              src={currentPage.imageUrl}
              alt={`Facsimile ${currentPage.label}`}
              className="tei-facsimile-img"
              style={{
                width: `${zoom}%`,
                transform: rotation ? `rotate(${rotation}deg)` : undefined,
              }}
            />
          </div>
        </>
      ) : (
        <div className="tei-facsimile-empty">
          <p>
            Load a local manuscript scan or paste a direct image /{" "}
            <strong>IIIF Manifest</strong> URL to transcribe side-by-side.
          </p>
          <p className="tei-facsimile-empty-hint">
            Use <code>+ &lt;pb facs=&quot;…&quot;/&gt;</code> to anchor page
            breaks in your manuscript; clicking any linked{" "}
            <code>&lt;pb/&gt;</code> jumps straight back to its scan.
          </p>
        </div>
      )}
    </section>
  );
}
