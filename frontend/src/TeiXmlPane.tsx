import { useEffect, useMemo, useRef, useState } from "react";
import {
  tokenizeXmlLine,
  type XmlColRange,
  type XmlSelectionSync,
} from "./xmlHighlightUtils";

export type XmlPaneLayout = "bottom" | "side";

interface TeiXmlPaneProps {
  xml: string;
  wrapClass: string;
  errorLines: Set<number>;
  selectionSync?: XmlSelectionSync;
  collapsed: boolean;
  layout: XmlPaneLayout;
  isEditing: boolean;
  onToggleCollapsed: () => void;
  onToggleLayout: () => void;
  onStartEdit: () => void;
  onCancelEdit: () => void;
  onApplyXml: (nextXml: string) => string | null;
  onLineClick?: (lineNumber: number) => void;
}

function XmlEditArea({
  initialXml,
  layout,
  onApplyXml,
  onCancelEdit,
}: {
  initialXml: string;
  layout: XmlPaneLayout;
  onApplyXml: (nextXml: string) => string | null;
  onCancelEdit: () => void;
}) {
  const [draftXml, setDraftXml] = useState(initialXml);
  const [editError, setEditError] = useState<string | null>(null);

  const handleApply = () => {
    const err = onApplyXml(draftXml);
    if (err) {
      setEditError(err);
    } else {
      setEditError(null);
    }
  };

  return (
    <div className="tei-xml-edit-wrap">
      <div className="tei-xml-edit-actions">
        <span className="tei-xml-edit-hint">
          Two-way XML mode — edit raw TEI XML and click Apply to update the manuscript.
        </span>
        <div className="tei-xml-pane-actions">
          <button
            type="button"
            className="tei-file-btn tei-file-btn-primary"
            onClick={handleApply}
          >
            Apply XML
          </button>
          <button
            type="button"
            className="tei-file-btn"
            onClick={onCancelEdit}
          >
            Cancel
          </button>
        </div>
      </div>
      {editError && (
        <div role="alert" className="tei-error-banner">
          <span aria-hidden="true">⚠ </span>
          {editError}
        </div>
      )}
      <textarea
        className="tei-xml-edit-textarea"
        dir="ltr"
        rows={layout === "side" ? 24 : 16}
        spellCheck={false}
        aria-label="Editable raw TEI XML"
        value={draftXml}
        onChange={(e) => setDraftXml(e.target.value)}
      />
    </div>
  );
}

function renderHighlightedTokens(
  line: string,
  highlight?: XmlColRange
) {
  const tokens = tokenizeXmlLine(line);
  if (tokens.length === 0) return " ";

  let col = 1;
  return tokens.map((tok, tIdx) => {
    const tokStart = col;
    const tokEnd = col + tok.text.length;
    col = tokEnd;

    if (!highlight || tokEnd <= highlight.startCol || tokStart >= highlight.endCol) {
      return (
        <span key={tIdx} className={`tei-xml-tok-${tok.type}`}>
          {tok.text}
        </span>
      );
    }

    const relStart = Math.max(0, highlight.startCol - tokStart);
    const relEnd = Math.min(tok.text.length, highlight.endCol - tokStart);
    const before = tok.text.slice(0, relStart);
    const middle = tok.text.slice(relStart, relEnd);
    const after = tok.text.slice(relEnd);

    return (
      <span key={tIdx} className={`tei-xml-tok-${tok.type}`}>
        {before}
        <mark className="tei-xml-sync-mark">{middle}</mark>
        {after}
      </span>
    );
  });
}

export function TeiXmlPane({
  xml,
  wrapClass,
  errorLines,
  selectionSync,
  collapsed,
  layout,
  isEditing,
  onToggleCollapsed,
  onToggleLayout,
  onStartEdit,
  onCancelEdit,
  onApplyXml,
  onLineClick,
}: TeiXmlPaneProps) {
  const [copied, setCopied] = useState(false);
  const previewRef = useRef<HTMLDivElement | null>(null);
  const lineRefs = useRef<Map<number, HTMLDivElement>>(new Map());

  const lines = useMemo(() => xml.split("\n"), [xml]);
  const activeLine = selectionSync?.activeLine ?? null;

  useEffect(() => {
    if (collapsed || isEditing || activeLine === null) return;
    const container = previewRef.current;
    const lineEl = lineRefs.current.get(activeLine);
    if (!container || !lineEl) return;

    const lineTop = lineEl.offsetTop;
    const lineBottom = lineTop + lineEl.offsetHeight;
    const viewTop = container.scrollTop;
    const viewBottom = viewTop + container.clientHeight;

    if (lineTop < viewTop + 12) {
      container.scrollTop = Math.max(0, lineTop - 24);
    } else if (lineBottom > viewBottom - 12) {
      container.scrollTop = lineBottom - container.clientHeight + 24;
    }
  }, [activeLine, collapsed, isEditing]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(xml);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard API unavailable
    }
  };

  return (
    <section
      className={`tei-xml-pane ${layout === "side" ? "is-side" : ""} ${collapsed ? "is-collapsed" : ""}`}
      aria-label="Serialized TEI XML"
    >
      <div className="tei-xml-pane-bar">
        <div className="tei-xml-pane-title-wrap">
          <button
            type="button"
            className="tei-xml-collapse-btn"
            onClick={onToggleCollapsed}
            aria-expanded={!collapsed}
          >
            <span aria-hidden="true">{collapsed ? "▸" : "▾"}</span>
            <span className="tei-xml-header">Serialized TEI XML</span>
          </button>
          <span className="tei-xml-line-count">{lines.length} lines</span>
          {errorLines.size > 0 && (
            <span className="tei-xml-error-pill">
              ⚠ {errorLines.size} line{errorLines.size === 1 ? "" : "s"}
            </span>
          )}
        </div>

        <div className="tei-xml-pane-actions">
          {!collapsed && !isEditing && (
            <>
              <button
                type="button"
                className="tei-file-btn"
                onClick={handleCopy}
                title="Copy TEI XML to clipboard"
              >
                {copied ? "✓ Copied" : "Copy"}
              </button>
              <button
                type="button"
                className="tei-file-btn"
                onClick={onToggleLayout}
                title={
                  layout === "side"
                    ? "Dock XML pane below the editor"
                    : "Show XML pane side-by-side with the manuscript"
                }
              >
                {layout === "side" ? "Dock Bottom" : "Side-by-Side"}
              </button>
              <button
                type="button"
                className="tei-file-btn"
                onClick={onStartEdit}
                title="Edit raw TEI XML directly and apply changes back to the editor"
              >
                Edit XML
              </button>
            </>
          )}
        </div>
      </div>

      {!collapsed && isEditing && (
        <XmlEditArea
          initialXml={xml}
          layout={layout}
          onApplyXml={onApplyXml}
          onCancelEdit={onCancelEdit}
        />
      )}

      {!collapsed && !isEditing && (
        <div ref={previewRef} className={`tei-xml-preview ${wrapClass}`}>
          <code className="tei-xml-code">
            {lines.map((line, idx) => {
              const lineNumber = idx + 1;
              const isErr = errorLines.has(lineNumber);
              const highlight = selectionSync?.rangesByLine[lineNumber];
              const isSelected = Boolean(highlight);
              const isActive = !isSelected && activeLine === lineNumber;
              return (
                <div
                  key={lineNumber}
                  ref={(el) => {
                    if (el) {
                      lineRefs.current.set(lineNumber, el);
                    } else {
                      lineRefs.current.delete(lineNumber);
                    }
                  }}
                  className={`tei-xml-line ${isErr ? "is-error-line" : ""} ${isSelected ? "is-selected-line" : ""} ${isActive ? "is-active-line" : ""}`}
                  onClick={() => onLineClick?.(lineNumber)}
                >
                  <span className="tei-xml-gutter" aria-hidden="true">
                    {isErr ? `⚠ ${lineNumber}` : lineNumber}
                  </span>
                  <span className="tei-xml-line-content" dir="ltr">
                    {renderHighlightedTokens(line, highlight)}
                  </span>
                </div>
              );
            })}
          </code>
        </div>
      )}
    </section>
  );
}
