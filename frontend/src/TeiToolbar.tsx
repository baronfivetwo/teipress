import type { CSSProperties } from "react";
import { setBlockType } from "prosemirror-commands";
import { redo, undo } from "prosemirror-history";
import type { EditorView } from "prosemirror-view";
import { teiSchema } from "./TeiSchema";
import {
  TEI_MARK_TAGS,
  TEI_MILESTONE_TAGS,
  TEI_TAG_MAP,
} from "./teiTagRegistry";
import type { SelectionSnapshot } from "./selectionUtils";
import {
  canInsertDivBlock,
  canToggleHead,
  insertDivBlock,
  insertNewDiv,
  insertOrWrapChoice,
  insertTeiMilestone,
  selectBreadcrumbNode,
  setTeiBlockType,
  toggleTeiBlockType,
  toggleTeiMark,
} from "./teiCommands";
import type { DocumentDirection } from "./bidiUtils";

export type EditorTab = "manuscript" | "entities" | "header";

interface TeiToolbarProps {
  view: EditorView | null;
  snapshot: SelectionSnapshot | null;
  activeTab: EditorTab;
  onTabChange: (tab: EditorTab) => void;
  entityCount: number;
  showTagLabels: boolean;
  onToggleTagLabels: () => void;
  showOutline: boolean;
  onToggleOutline: () => void;
  showFacsimile: boolean;
  onToggleFacsimile: () => void;
  showCharKeyboard: boolean;
  onToggleCharKeyboard: () => void;
  docDirection: DocumentDirection;
  onChangeDocDirection: (dir: DocumentDirection) => void;
  onOpenPalette: () => void;
  fileName: string;
  isDirty: boolean;
  draftSavedAt: string | null;
  fileStatusMessage: string | null;
  onOpen: () => void;
  onImport: () => void;
  onSave: () => void;
  onSaveAs: () => void;
  onExport: () => void;
  onClose: () => void;
}

export function TeiToolbar({
  view,
  snapshot,
  activeTab,
  onTabChange,
  entityCount,
  showTagLabels,
  onToggleTagLabels,
  showOutline,
  onToggleOutline,
  showFacsimile,
  onToggleFacsimile,
  showCharKeyboard,
  onToggleCharKeyboard,
  docDirection,
  onChangeDocDirection,
  onOpenPalette,
  fileName,
  isDirty,
  draftSavedAt,
  fileStatusMessage,
  onOpen,
  onImport,
  onSave,
  onSaveAs,
  onExport,
  onClose,
}: TeiToolbarProps) {
  if (!view || !snapshot) return null;

  const entityTags = TEI_MARK_TAGS.filter((t) => t.group === "entities");
  const inlineTags = TEI_MARK_TAGS.filter((t) => t.group === "inline");
  const editorialMarks = TEI_MARK_TAGS.filter((t) => t.group === "editorial");

  const canUndo = undo(view.state);
  const canRedo = redo(view.state);
  const canSetP = setBlockType(teiSchema.nodes.p)(view.state);
  const canSetHead = canToggleHead(view);
  const canSetQuote = setBlockType(teiSchema.nodes.block_quote)(view.state);
  const headActive = snapshot.activeBlock?.name === "head";
  const blockQuoteActive = snapshot.activeBlock?.name === "quote";
  const canAddLg = canInsertDivBlock(view, "lg");
  const canAddList = canInsertDivBlock(view, "list");
  const canAddTable = canInsertDivBlock(view, "table");
  const canAddSp = canInsertDivBlock(view, "sp");
  const choiceActive = Boolean(snapshot.selectedChoice);
  const gapActive = snapshot.selectedMilestone?.name === "gap";

  return (
    <div className="tei-toolbar">
      {/* File Bar: Open / Save / Save As + Document Status */}
      <div className="tei-file-bar">
        <div className="tei-file-actions">
          <button
            type="button"
            className="tei-file-btn"
            onClick={onOpen}
            title="Open TEI XML file (Ctrl/Cmd+O)"
          >
            Open…
          </button>
          <button
            type="button"
            className="tei-file-btn"
            onClick={onImport}
            title="Import Plain Text (.txt), Markdown (.md), LaTeX (.tex), Word (.docx), ALTO/PAGE XML (.xml), or eScriptorium/Transkribus ZIP (.zip)"
          >
            Import…
          </button>
          <button
            type="button"
            className={`tei-file-btn ${isDirty ? "tei-file-btn-primary" : ""}`}
            onClick={onSave}
            title="Save TEI XML file (Ctrl/Cmd+S)"
          >
            {isDirty ? "Save*" : "Save"}
          </button>
          <button
            type="button"
            className="tei-file-btn"
            onClick={onSaveAs}
            title="Save TEI XML as a new file (Ctrl/Cmd+Shift+S)"
          >
            Save As…
          </button>
          <button
            type="button"
            className="tei-file-btn"
            onClick={onExport}
            title="Preview Reading View (HTML / Print PDF), Markdown, or LaTeX export"
          >
            Export…
          </button>
          <button
            type="button"
            className="tei-file-btn"
            onClick={onClose}
            title="Close current document and clear the editor"
          >
            Close
          </button>
        </div>

        <div className="tei-view-tabs" role="tablist" aria-label="Document view">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "manuscript"}
            className={`tei-view-tab ${activeTab === "manuscript" ? "is-active" : ""}`}
            onClick={() => onTabChange("manuscript")}
          >
            Manuscript
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "entities"}
            className={`tei-view-tab ${activeTab === "entities" ? "is-active" : ""}`}
            onClick={() => onTabChange("entities")}
          >
            Entities{entityCount > 0 ? ` (${entityCount})` : ""}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "header"}
            className={`tei-view-tab ${activeTab === "header" ? "is-active" : ""}`}
            onClick={() => onTabChange("header")}
          >
            Header Metadata
          </button>
        </div>

        <div className="tei-file-meta">
          <span className="tei-file-name">
            {fileName}
            {isDirty && (
              <span className="tei-file-dirty" title="Unsaved changes">
                {" "}
                ● Modified
              </span>
            )}
          </span>
          {isDirty && draftSavedAt && (
            <span className="tei-draft-status" title="Local recovery snapshot saved">
              Draft {draftSavedAt}
            </span>
          )}
          {!isDirty && fileStatusMessage && (
            <span className="tei-file-status">✓ {fileStatusMessage}</span>
          )}
        </div>
      </div>

      {/* Top Row: Breadcrumb + History (shown when editing manuscript) */}
      {activeTab === "manuscript" && (
        <>
          <div className="tei-toolbar-top">
        <nav className="tei-breadcrumb" aria-label="TEI element path">
          {snapshot.path.map((item, idx) => (
            <span key={`${item.name}-${idx}`} className="tei-breadcrumb-segment">
              {idx > 0 && <span className="tei-breadcrumb-sep">&rsaquo;</span>}
              <button
                type="button"
                className={`tei-breadcrumb-btn tei-breadcrumb-${item.kind}`}
                onMouseDown={(e) => {
                  e.preventDefault();
                  if (item.pos !== null) {
                    selectBreadcrumbNode(view, item.pos, item.kind);
                  }
                }}
                title={item.summary ? `<${item.name} ${item.summary}>` : `<${item.name}>`}
              >
                &lt;{item.name}&gt;
                {item.summary && (
                  <span className="tei-breadcrumb-attr"> {item.summary}</span>
                )}
              </button>
            </span>
          ))}
        </nav>

        <div className="tei-history-controls">
          <button
            type="button"
            className="tei-tag-btn"
            onMouseDown={(e) => {
              e.preventDefault();
              onOpenPalette();
            }}
            title="Open Quick-Tag Command Palette (Ctrl/Cmd+K or Ctrl/Cmd+Shift+P)"
          >
            Quick Tag (Ctrl+K)
          </button>
          <button
            type="button"
            className={`tei-tag-btn ${showOutline ? "is-active" : ""}`}
            aria-pressed={showOutline}
            onMouseDown={(e) => {
              e.preventDefault();
              onToggleOutline();
            }}
            title="Toggle Document Outline Navigator"
          >
            Outline
          </button>
          <button
            type="button"
            className={`tei-tag-btn ${showFacsimile ? "is-active" : ""}`}
            aria-pressed={showFacsimile}
            onMouseDown={(e) => {
              e.preventDefault();
              onToggleFacsimile();
            }}
            title="Toggle Side-by-Side Facsimile Manuscript Viewer (<pb facs='…'/>)"
          >
            Facsimile
          </button>
          <button
            type="button"
            className={`tei-tag-btn ${showCharKeyboard ? "is-active" : ""}`}
            aria-pressed={showCharKeyboard}
            onMouseDown={(e) => {
              e.preventDefault();
              onToggleCharKeyboard();
            }}
            title="Toggle Special-Character Virtual Keyboard (Ctrl/Cmd+.)"
          >
            Ω Chars
          </button>
          <div
            className="tei-wrap-switcher"
            role="group"
            aria-label="Manuscript text direction"
            title="Manuscript text direction (Auto BiDi, Left-to-Right, or Right-to-Left)"
          >
            {(
              [
                { value: "auto", label: "BiDi" },
                { value: "ltr", label: "LTR" },
                { value: "rtl", label: "RTL" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.value}
                type="button"
                className={`tei-wrap-btn ${docDirection === opt.value ? "is-active" : ""}`}
                aria-pressed={docDirection === opt.value}
                onMouseDown={(e) => {
                  e.preventDefault();
                  onChangeDocDirection(opt.value);
                }}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            className={`tei-tag-btn ${showTagLabels ? "is-active" : ""}`}
            aria-pressed={showTagLabels}
            onMouseDown={(e) => {
              e.preventDefault();
              onToggleTagLabels();
            }}
            title="Toggle inline TEI tag labels in the manuscript (improves non-color readability)"
          >
            Tag labels
          </button>
          <button
            type="button"
            className="tei-tag-btn"
            disabled={!canUndo}
            onMouseDown={(e) => {
              e.preventDefault();
              undo(view.state, view.dispatch);
              view.focus();
            }}
            title="Undo (Ctrl/Cmd+Z)"
          >
            Undo
          </button>
          <button
            type="button"
            className="tei-tag-btn"
            disabled={!canRedo}
            onMouseDown={(e) => {
              e.preventDefault();
              redo(view.state, view.dispatch);
              view.focus();
            }}
            title="Redo (Ctrl/Cmd+Y)"
          >
            Redo
          </button>
        </div>
      </div>

      {/* Tag Palette Row */}
      <div className="tei-toolbar-groups">
        {/* Entities */}
        <div className="tei-tag-group">
          <span className="tei-tag-group-label">Entities</span>
          <div className="tei-tag-group-buttons">
            {entityTags.map((tag) => {
              const active = Boolean(snapshot.activeMarks[tag.name]);
              const allowed = snapshot.allowedMarks.includes(tag.name);
              return (
                <button
                  key={tag.name}
                  type="button"
                  disabled={!allowed}
                  aria-pressed={active}
                  className={`tei-tag-btn ${active ? "is-active" : ""}`}
                  style={{ "--tag-accent": tag.accentColor } as CSSProperties}
                  title={`${tag.description}${tag.shortcut ? ` (${tag.shortcut})` : ""}`}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    toggleTeiMark(view, tag.name, snapshot);
                  }}
                >
                  &lt;{tag.label}&gt;
                </button>
              );
            })}
          </div>
        </div>

        {/* General Inline */}
        <div className="tei-tag-group">
          <span className="tei-tag-group-label">Inline</span>
          <div className="tei-tag-group-buttons">
            {inlineTags.map((tag) => {
              const active = Boolean(snapshot.activeMarks[tag.name]);
              const allowed = snapshot.allowedMarks.includes(tag.name);
              return (
                <button
                  key={tag.name}
                  type="button"
                  disabled={!allowed}
                  aria-pressed={active}
                  className={`tei-tag-btn ${active ? "is-active" : ""}`}
                  style={{ "--tag-accent": tag.accentColor } as CSSProperties}
                  title={`${tag.description}${tag.shortcut ? ` (${tag.shortcut})` : ""}`}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    toggleTeiMark(view, tag.name, snapshot);
                  }}
                >
                  &lt;{tag.label}&gt;
                </button>
              );
            })}
          </div>
        </div>

        {/* Editorial & Textual Criticism */}
        <div className="tei-tag-group">
          <span className="tei-tag-group-label">Editorial</span>
          <div className="tei-tag-group-buttons">
            {editorialMarks.map((tag) => {
              const active = Boolean(snapshot.activeMarks[tag.name]);
              const allowed = snapshot.allowedMarks.includes(tag.name);
              return (
                <button
                  key={tag.name}
                  type="button"
                  disabled={!allowed}
                  aria-pressed={active}
                  className={`tei-tag-btn ${active ? "is-active" : ""}`}
                  style={{ "--tag-accent": tag.accentColor } as CSSProperties}
                  title={`${tag.description}${tag.shortcut ? ` (${tag.shortcut})` : ""}`}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    toggleTeiMark(view, tag.name, snapshot);
                  }}
                >
                  &lt;{tag.label}&gt;
                </button>
              );
            })}
            <button
              type="button"
              disabled={!snapshot.canInsertInlineNode}
              aria-pressed={choiceActive}
              className={`tei-tag-btn ${choiceActive ? "is-active" : ""}`}
              style={
                {
                  "--tag-accent": TEI_TAG_MAP.choice?.accentColor ?? "#0072B2",
                } as CSSProperties
              }
              title={
                TEI_TAG_MAP.choice?.description ??
                "Dual reading (<sic>/<corr>, <orig>/<reg>, or <abbr>/<expan>)"
              }
              onMouseDown={(e) => {
                e.preventDefault();
                insertOrWrapChoice(view);
              }}
            >
              &lt;choice&gt;
            </button>
            <button
              type="button"
              disabled={!snapshot.canInsertInlineNode}
              aria-pressed={gapActive}
              className={`tei-tag-btn ${gapActive ? "is-active" : ""}`}
              style={
                {
                  "--tag-accent": TEI_TAG_MAP.gap?.accentColor ?? "#E69F00",
                } as CSSProperties
              }
              title={
                TEI_TAG_MAP.gap?.description ??
                "Omitted or missing material (<gap/>)"
              }
              onMouseDown={(e) => {
                e.preventDefault();
                insertTeiMilestone(view, "gap");
              }}
            >
              &lt;gap/&gt;
            </button>
          </div>
        </div>

        {/* Milestones */}
        <div className="tei-tag-group">
          <span className="tei-tag-group-label">Milestones</span>
          <div className="tei-tag-group-buttons">
            {TEI_MILESTONE_TAGS.map((tag) => (
              <button
                key={tag.name}
                type="button"
                disabled={!snapshot.canInsertInlineNode}
                className="tei-tag-btn"
                style={{ "--tag-accent": tag.accentColor } as CSSProperties}
                title={`${tag.description}${tag.shortcut ? ` (${tag.shortcut})` : ""}`}
                onMouseDown={(e) => {
                  e.preventDefault();
                  insertTeiMilestone(view, tag.name as "lb" | "pb");
                }}
              >
                &lt;{tag.label}&gt;
              </button>
            ))}
          </div>
        </div>

        {/* Structure */}
        <div className="tei-tag-group">
          <span className="tei-tag-group-label">Structure</span>
          <div className="tei-tag-group-buttons">
            <button
              type="button"
              disabled={!canSetP}
              aria-pressed={snapshot.activeBlock?.name === "p"}
              className={`tei-tag-btn ${snapshot.activeBlock?.name === "p" ? "is-active" : ""}`}
              title="Convert block to paragraph (<p>)"
              onMouseDown={(e) => {
                e.preventDefault();
                setTeiBlockType(view, "p");
              }}
            >
              &lt;p&gt;
            </button>
            <button
              type="button"
              disabled={!headActive && !canSetHead}
              aria-pressed={headActive}
              className={`tei-tag-btn ${headActive ? "is-active" : ""}`}
              title={
                headActive
                  ? "Convert heading back to default block"
                  : "Convert first block of section, list, or stanza to heading (<head>)"
              }
              onMouseDown={(e) => {
                e.preventDefault();
                toggleTeiBlockType(view, "head");
              }}
            >
              &lt;head&gt;
            </button>
            <button
              type="button"
              disabled={!blockQuoteActive && !canSetQuote}
              aria-pressed={blockQuoteActive}
              className={`tei-tag-btn ${blockQuoteActive ? "is-active" : ""}`}
              title={
                blockQuoteActive
                  ? "Convert block quotation back to paragraph (<p>)"
                  : "Convert entire paragraph to a block quotation (<quote>)"
              }
              onMouseDown={(e) => {
                e.preventDefault();
                toggleTeiBlockType(view, "block_quote");
              }}
            >
              block &lt;quote&gt;
            </button>
            <button
              type="button"
              disabled={!canAddLg}
              className="tei-tag-btn"
              title="Insert verse line group (<lg><l>...</l></lg>)"
              onMouseDown={(e) => {
                e.preventDefault();
                insertDivBlock(view, "lg");
              }}
            >
              +&lt;lg&gt;
            </button>
            <button
              type="button"
              disabled={!canAddList}
              className="tei-tag-btn"
              title="Insert list (<list><item>…</item></list>)"
              onMouseDown={(e) => {
                e.preventDefault();
                insertDivBlock(view, "list");
              }}
            >
              +&lt;list&gt;
            </button>
            <button
              type="button"
              disabled={!canAddTable}
              className="tei-tag-btn"
              title="Insert 2×2 table (<table><row><cell>…</cell></row></table>)"
              onMouseDown={(e) => {
                e.preventDefault();
                insertDivBlock(view, "table");
              }}
            >
              +&lt;table&gt;
            </button>
            <button
              type="button"
              disabled={!canAddSp}
              className="tei-tag-btn"
              style={
                {
                  "--tag-accent": TEI_TAG_MAP.sp?.accentColor ?? "#E69F00",
                } as CSSProperties
              }
              title="Insert dramatic speech (<sp @who><speaker>…</speaker><p>…</p></sp>)"
              onMouseDown={(e) => {
                e.preventDefault();
                insertDivBlock(view, "sp");
              }}
            >
              +&lt;sp&gt;
            </button>
            <button
              type="button"
              disabled={!snapshot.enclosingDiv}
              className="tei-tag-btn"
              title="Insert a new section (<div>)"
              onMouseDown={(e) => {
                e.preventDefault();
                insertNewDiv(view);
              }}
            >
              +&lt;div&gt;
            </button>
          </div>
        </div>
      </div>
        </>
      )}
    </div>
  );
}
