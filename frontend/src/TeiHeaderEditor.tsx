import { useMemo, useState } from "react";
import { confirmAction } from "./tauriBridge";
import {
  DEFAULT_TEI_HEADER_XML,
  parseHeaderMetadata,
  updateHeaderMetadataField,
  validateRawHeaderXml,
  type TeiHeaderMetadata,
} from "./teiHeaderUtils";

interface TeiHeaderEditorProps {
  headerXml: string;
  onHeaderXmlChange: (nextHeaderXml: string) => void;
}

export function TeiHeaderEditor({
  headerXml,
  onHeaderXmlChange,
}: TeiHeaderEditorProps) {
  const [mode, setMode] = useState<"form" | "raw">("form");

  const parsed = useMemo(() => parseHeaderMetadata(headerXml), [headerXml]);
  const rawError = useMemo(
    () => (mode === "raw" ? validateRawHeaderXml(headerXml) : null),
    [headerXml, mode]
  );

  const handleFieldChange = (field: keyof TeiHeaderMetadata, value: string) => {
    try {
      const updated = updateHeaderMetadataField(headerXml, field, value);
      onHeaderXmlChange(updated);
    } catch {
      // Keep current XML if header is malformed; user can fix in Raw XML mode
    }
  };

  const handleResetHeader = async () => {
    if (
      await confirmAction(
        "Reset <teiHeader> to the default blank TEI metadata template?",
        "Reset Metadata"
      )
    ) {
      onHeaderXmlChange(DEFAULT_TEI_HEADER_XML);
    }
  };

  return (
    <section className="tei-header-editor" aria-label="TEI Header Metadata">
      <div className="tei-header-editor-top">
        <div>
          <h2 className="tei-header-editor-title">
            Document Metadata (<code>&lt;teiHeader&gt;</code>)
          </h2>
          <p className="tei-header-editor-subtitle">
            Bibliographic and archival metadata embedded in the saved{" "}
            <code>&lt;TEI&gt;</code> document.
          </p>
        </div>

        <div className="tei-header-editor-actions">
          <div
            className="tei-wrap-switcher"
            role="group"
            aria-label="Header editor mode"
          >
            <button
              type="button"
              className={`tei-wrap-btn ${mode === "form" ? "is-active" : ""}`}
              aria-pressed={mode === "form"}
              onClick={() => setMode("form")}
            >
              Form
            </button>
            <button
              type="button"
              className={`tei-wrap-btn ${mode === "raw" ? "is-active" : ""}`}
              aria-pressed={mode === "raw"}
              onClick={() => setMode("raw")}
            >
              Raw XML
            </button>
          </div>
          <button
            type="button"
            className="tei-file-btn"
            onClick={handleResetHeader}
            title="Reset <teiHeader> to default template"
          >
            Reset Header
          </button>
        </div>
      </div>

      {mode === "form" ? (
        parsed.parseError ? (
          <div role="alert" className="tei-error-banner">
            <strong>Unable to display form:</strong> {parsed.parseError}{" "}
            <button
              type="button"
              className="tei-inline-link-btn"
              onClick={() => setMode("raw")}
            >
              Switch to Raw XML to fix
            </button>
          </div>
        ) : (
          <div className="tei-header-form-grid">
            {/* Title Statement */}
            <div className="tei-header-card">
              <div className="tei-header-card-heading">
                Title Statement <code>&lt;titleStmt&gt;</code>
              </div>

              <label className="tei-header-field">
                <span className="tei-header-label">
                  Title <code>&lt;title&gt;</code>
                </span>
                <input
                  type="text"
                  className="tei-inspector-input"
                  value={parsed.metadata.title}
                  placeholder="Untitled"
                  onChange={(e) => handleFieldChange("title", e.target.value)}
                />
              </label>

              <div className="tei-header-two-col">
                <label className="tei-header-field">
                  <span className="tei-header-label">
                    Author <code>&lt;author&gt;</code>
                  </span>
                  <input
                    type="text"
                    className="tei-inspector-input"
                    value={parsed.metadata.author}
                    placeholder="Optional (e.g. Herman Melville)"
                    onChange={(e) =>
                      handleFieldChange("author", e.target.value)
                    }
                  />
                </label>

                <label className="tei-header-field">
                  <span className="tei-header-label">
                    Editor <code>&lt;editor&gt;</code>
                  </span>
                  <input
                    type="text"
                    className="tei-inspector-input"
                    value={parsed.metadata.editor}
                    placeholder="Optional (e.g. Jane Doe)"
                    onChange={(e) =>
                      handleFieldChange("editor", e.target.value)
                    }
                  />
                </label>
              </div>
            </div>

            {/* Publication Statement */}
            <div className="tei-header-card">
              <div className="tei-header-card-heading">
                Publication Statement <code>&lt;publicationStmt&gt;</code>
              </div>
              {parsed.publicationStmtIsComplex ? (
                <div className="tei-header-complex-note">
                  This <code>&lt;publicationStmt&gt;</code> contains structured
                  TEI elements (such as <code>&lt;publisher&gt;</code>,{" "}
                  <code>&lt;date&gt;</code>, or <code>&lt;availability&gt;</code>
                  ). It is preserved automatically on save.{" "}
                  <button
                    type="button"
                    className="tei-inline-link-btn"
                    onClick={() => setMode("raw")}
                  >
                    Edit in Raw XML
                  </button>
                </div>
              ) : (
                <label className="tei-header-field">
                  <span className="tei-header-label">
                    Publication Info <code>&lt;p&gt;</code>
                  </span>
                  <textarea
                    rows={3}
                    className="tei-inspector-input tei-header-textarea"
                    value={parsed.metadata.publicationStmt}
                    placeholder="e.g. Digital scholarly edition, 2026"
                    onChange={(e) =>
                      handleFieldChange("publicationStmt", e.target.value)
                    }
                  />
                </label>
              )}
            </div>

            {/* Source Description */}
            <div className="tei-header-card">
              <div className="tei-header-card-heading">
                Source Description <code>&lt;sourceDesc&gt;</code>
              </div>
              {parsed.sourceDescIsComplex ? (
                <div className="tei-header-complex-note">
                  This <code>&lt;sourceDesc&gt;</code> contains structured TEI
                  markup (such as <code>&lt;bibl&gt;</code> or{" "}
                  <code>&lt;msDesc&gt;</code>). It is preserved automatically on
                  save.{" "}
                  <button
                    type="button"
                    className="tei-inline-link-btn"
                    onClick={() => setMode("raw")}
                  >
                    Edit in Raw XML
                  </button>
                </div>
              ) : (
                <label className="tei-header-field">
                  <span className="tei-header-label">
                    Source Info <code>&lt;p&gt;</code>
                  </span>
                  <textarea
                    rows={3}
                    className="tei-inspector-input tei-header-textarea"
                    value={parsed.metadata.sourceDesc}
                    placeholder="e.g. Born digital, or transcribed from 1851 first edition"
                    onChange={(e) =>
                      handleFieldChange("sourceDesc", e.target.value)
                    }
                  />
                </label>
              )}
            </div>

            {/* Preserved Extra Sections Indicator */}
            {parsed.extraSections.length > 0 && (
              <div className="tei-header-preserved-note">
                Preserving additional header sections on save:{" "}
                {parsed.extraSections.map((name, idx) => (
                  <span key={`${name}-${idx}`}>
                    {idx > 0 && ", "}
                    <code>&lt;{name}&gt;</code>
                  </span>
                ))}
                .{" "}
                <button
                  type="button"
                  className="tei-inline-link-btn"
                  onClick={() => setMode("raw")}
                >
                  Inspect in Raw XML
                </button>
              </div>
            )}
          </div>
        )
      ) : (
        <div className="tei-header-raw-wrap">
          <textarea
            className="tei-header-raw-textarea"
            value={headerXml}
            spellCheck={false}
            rows={16}
            aria-label="Raw teiHeader XML"
            onChange={(e) => onHeaderXmlChange(e.target.value)}
          />
          {rawError && (
            <div role="alert" className="tei-error-banner">
              {rawError}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
