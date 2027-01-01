import { useEffect, useMemo, useRef, useState } from "react";
import { setBlockType } from "prosemirror-commands";
import type { EditorView } from "prosemirror-view";
import { teiSchema } from "./TeiSchema";
import { TEI_MARK_TAGS, TEI_MILESTONE_TAGS, TEI_TAG_MAP } from "./teiTagRegistry";
import type { SelectionSnapshot } from "./selectionUtils";
import {
  canInsertDivBlock,
  canToggleHead,
  insertDivBlock,
  insertNewDiv,
  insertOrWrapChoice,
  insertTeiMilestone,
  setTeiBlockType,
  toggleTeiBlockType,
  toggleTeiMark,
} from "./teiCommands";
import type { DocumentDirection } from "./bidiUtils";

interface PaletteCommand {
  id: string;
  label: string;
  tag?: string;
  group: string;
  description: string;
  keywords: string;
  accentColor?: string;
  active?: boolean;
  disabled?: boolean;
  shortcut?: string;
  run: () => void;
}

interface TeiCommandPaletteProps {
  view: EditorView | null;
  snapshot: SelectionSnapshot | null;
  showOutline: boolean;
  showFacsimile: boolean;
  showCharKeyboard: boolean;
  docDirection: DocumentDirection;
  onToggleOutline: () => void;
  onToggleFacsimile: () => void;
  onToggleCharKeyboard: () => void;
  onChangeDocDirection: (dir: DocumentDirection) => void;
  onOpenStats: () => void;
  onImportDocument: () => void;
  onOpenExport: () => void;
  onToggleXmlPane: () => void;
  onEditRawXml: () => void;
  onSwitchTab: (tab: "manuscript" | "entities" | "header") => void;
  onClose: () => void;
}

export function TeiCommandPalette({
  view,
  snapshot,
  showOutline,
  showFacsimile,
  showCharKeyboard,
  docDirection,
  onToggleOutline,
  onToggleFacsimile,
  onToggleCharKeyboard,
  onChangeDocDirection,
  onOpenStats,
  onImportDocument,
  onOpenExport,
  onToggleXmlPane,
  onEditRawXml,
  onSwitchTab,
  onClose,
}: TeiCommandPaletteProps) {
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const commands = useMemo<PaletteCommand[]>(() => {
    const items: PaletteCommand[] = [];

    if (view && snapshot) {
      // Inline & Editorial marks
      for (const tag of TEI_MARK_TAGS) {
        const active = Boolean(snapshot.activeMarks[tag.name]);
        const allowed = snapshot.allowedMarks.includes(tag.name);
        const groupLabel =
          tag.group === "entities"
            ? "Entities"
            : tag.group === "editorial"
              ? "Editorial"
              : "Inline";
        items.push({
          id: `mark-${tag.name}`,
          label: `<${tag.label}>`,
          tag: tag.name,
          group: groupLabel,
          description: tag.description,
          keywords: `${tag.name} ${tag.label} ${tag.description} ${groupLabel}`,
          accentColor: tag.accentColor,
          active,
          disabled: !allowed,
          shortcut: tag.shortcut,
          run: () => toggleTeiMark(view, tag.name, snapshot),
        });
      }

      // <choice> & <gap/>
      items.push({
        id: "editorial-choice",
        label: "<choice>",
        tag: "choice",
        group: "Editorial",
        description:
          TEI_TAG_MAP.choice?.description ??
          "Dual reading (<sic>/<corr>, <orig>/<reg>, <abbr>/<expan>)",
        keywords: "choice sic corr orig reg abbr expan dual reading variant",
        accentColor: TEI_TAG_MAP.choice?.accentColor,
        active: Boolean(snapshot.selectedChoice),
        disabled: !snapshot.canInsertInlineNode,
        run: () => insertOrWrapChoice(view),
      });

      items.push({
        id: "editorial-gap",
        label: "<gap/>",
        tag: "gap",
        group: "Editorial",
        description:
          TEI_TAG_MAP.gap?.description ?? "Omitted or missing material (<gap/>)",
        keywords: "gap missing omitted illegible damaged",
        accentColor: TEI_TAG_MAP.gap?.accentColor,
        active: snapshot.selectedMilestone?.name === "gap",
        disabled: !snapshot.canInsertInlineNode,
        run: () => insertTeiMilestone(view, "gap"),
      });

      // Milestones (<lb/>, <pb/>)
      for (const tag of TEI_MILESTONE_TAGS) {
        items.push({
          id: `milestone-${tag.name}`,
          label: `<${tag.label}>`,
          tag: tag.name,
          group: "Milestones",
          description: tag.description,
          keywords: `${tag.name} ${tag.description} milestone break`,
          accentColor: tag.accentColor,
          disabled: !snapshot.canInsertInlineNode,
          shortcut: tag.shortcut,
          run: () => insertTeiMilestone(view, tag.name as "lb" | "pb"),
        });
      }

      // Structural blocks
      const canSetP = setBlockType(teiSchema.nodes.p)(view.state);
      const canSetHead = canToggleHead(view);
      const headActive = snapshot.activeBlock?.name === "head";
      const canSetQuote = setBlockType(teiSchema.nodes.block_quote)(view.state);
      const blockQuoteActive = snapshot.activeBlock?.name === "quote";

      items.push(
        {
          id: "block-p",
          label: "<p>",
          group: "Structure",
          description: "Convert block to paragraph",
          keywords: "p paragraph block",
          active: snapshot.activeBlock?.name === "p",
          disabled: !canSetP,
          run: () => setTeiBlockType(view, "p"),
        },
        {
          id: "block-head",
          label: "<head>",
          group: "Structure",
          description: headActive
            ? "Convert heading back to default block"
            : "Convert first block to section/list/stanza heading",
          keywords: "head heading title header",
          active: headActive,
          disabled: !headActive && !canSetHead,
          run: () => toggleTeiBlockType(view, "head"),
        },
        {
          id: "block-quote",
          label: "block <quote>",
          group: "Structure",
          description: blockQuoteActive
            ? "Convert block quotation back to paragraph"
            : "Convert paragraph to block quotation",
          keywords: "blockquote block quote quotation epigraph",
          active: blockQuoteActive,
          disabled: !blockQuoteActive && !canSetQuote,
          run: () => toggleTeiBlockType(view, "block_quote"),
        },
        {
          id: "insert-lg",
          label: "+<lg>",
          group: "Structure",
          description: "Insert verse line group (<lg><l>…</l></lg>)",
          keywords: "lg l verse stanza poem poetry line group",
          disabled: !canInsertDivBlock(view, "lg"),
          run: () => insertDivBlock(view, "lg"),
        },
        {
          id: "insert-list",
          label: "+<list>",
          group: "Structure",
          description: "Insert list (<list><item>…</item></list>)",
          keywords: "list item bulleted ordered",
          disabled: !canInsertDivBlock(view, "list"),
          run: () => insertDivBlock(view, "list"),
        },
        {
          id: "insert-table",
          label: "+<table>",
          group: "Structure",
          description: "Insert 2×2 table (<table><row><cell>…</cell></row></table>)",
          keywords: "table row cell grid",
          disabled: !canInsertDivBlock(view, "table"),
          run: () => insertDivBlock(view, "table"),
        },
        {
          id: "insert-sp",
          label: "+<sp>",
          group: "Structure",
          description: "Insert dramatic speech (<sp><speaker>…</speaker><p>…</p></sp>)",
          keywords: "sp speaker drama dialogue speech play",
          accentColor: TEI_TAG_MAP.sp?.accentColor,
          disabled: !canInsertDivBlock(view, "sp"),
          run: () => insertDivBlock(view, "sp"),
        },
        {
          id: "insert-div",
          label: "+<div>",
          group: "Structure",
          description: "Insert a new section (<div>)",
          keywords: "div section chapter division",
          disabled: !snapshot.enclosingDiv,
          run: () => insertNewDiv(view),
        }
      );
    }

    // Workspace actions
    items.push(
      {
        id: "view-outline",
        label: showOutline ? "Hide Outline Navigator" : "Show Outline Navigator",
        group: "Workspace",
        description: "Toggle the left document section outline sidebar",
        keywords: "outline sidebar sections navigator chapters",
        run: onToggleOutline,
      },
      {
        id: "view-facsimile",
        label: showFacsimile
          ? "Hide Facsimile Viewer"
          : "Show Facsimile Viewer",
        group: "Workspace",
        description:
          "View local manuscript scans or IIIF manifests side-by-side (<pb facs='…'/>)",
        keywords: "facsimile image scan iiif pb manuscript viewer",
        run: onToggleFacsimile,
      },
      {
        id: "view-char-keyboard",
        label: showCharKeyboard
          ? "Hide Special-Character Keyboard"
          : "Show Special-Character Keyboard",
        group: "Workspace",
        description:
          "Insert medieval, Greek, Semitic, diacritic, and custom Unicode glyphs",
        keywords:
          "special character virtual keyboard unicode glyph diacritic greek latin paleography hebrew symbol",
        shortcut: "Ctrl+.",
        run: onToggleCharKeyboard,
      },
      {
        id: "dir-auto",
        label: "Text Direction: Auto (BiDi)",
        group: "Workspace",
        description:
          "Detect LTR or RTL automatically per paragraph and @xml:lang",
        keywords: "direction bidi auto rtl ltr hebrew arabic syriac aramaic",
        active: docDirection === "auto",
        run: () => onChangeDocDirection("auto"),
      },
      {
        id: "dir-rtl",
        label: "Text Direction: Right-to-Left (RTL)",
        group: "Workspace",
        description:
          "Force right-to-left layout across the manuscript canvas",
        keywords: "direction rtl right to left hebrew arabic syriac aramaic",
        active: docDirection === "rtl",
        run: () => onChangeDocDirection("rtl"),
      },
      {
        id: "dir-ltr",
        label: "Text Direction: Left-to-Right (LTR)",
        group: "Workspace",
        description:
          "Force left-to-right layout across the manuscript canvas",
        keywords: "direction ltr left to right latin greek",
        active: docDirection === "ltr",
        run: () => onChangeDocDirection("ltr"),
      },
      {
        id: "view-stats",
        label: "Document & Tag Statistics",
        group: "Workspace",
        description:
          "View word count, character count, structure counts, and TEI tag breakdown",
        keywords: "statistics stats words count analytics tags",
        run: onOpenStats,
      },
      {
        id: "doc-import",
        label: "Import Document / LaTeX / ALTO / PAGE / ZIP…",
        group: "Workspace",
        description:
          "Convert .txt, .md, .tex, .docx, ALTO/PAGE XML, or eScriptorium/Transkribus .zip into TEI P5",
        keywords: "import docx word markdown txt tex latex alto page xml zip escriptorium transkribus convert",
        run: onImportDocument,
      },
      {
        id: "doc-export",
        label: "Export & Reading View…",
        group: "Workspace",
        description:
          "Preview typeset Reading View (HTML / Print PDF), Markdown, or LaTeX",
        keywords: "export html pdf print markdown latex reading view",
        run: onOpenExport,
      },
      {
        id: "view-xml-toggle",
        label: "Toggle XML Preview Pane",
        group: "Workspace",
        description: "Expand or collapse the live TEI XML pane",
        keywords: "xml preview collapse expand source",
        run: onToggleXmlPane,
      },
      {
        id: "view-xml-edit",
        label: "Edit Raw TEI XML",
        group: "Workspace",
        description: "Open the XML pane in two-way editable mode",
        keywords: "edit raw xml source two-way",
        run: onEditRawXml,
      },
      {
        id: "tab-entities",
        label: "Open Entities Tab",
        group: "Workspace",
        description: "Manage <listPerson>, <listPlace>, and <listOrg>",
        keywords: "entities authority person place org listPerson",
        run: () => onSwitchTab("entities"),
      },
      {
        id: "tab-header",
        label: "Open Header Metadata Tab",
        group: "Workspace",
        description: "Edit <teiHeader> title, author, editor, and source",
        keywords: "header metadata teiHeader title author sourceDesc",
        run: () => onSwitchTab("header"),
      }
    );

    return items;
  }, [
    view,
    snapshot,
    showOutline,
    showFacsimile,
    showCharKeyboard,
    docDirection,
    onToggleOutline,
    onToggleFacsimile,
    onToggleCharKeyboard,
    onChangeDocDirection,
    onOpenStats,
    onImportDocument,
    onOpenExport,
    onToggleXmlPane,
    onEditRawXml,
    onSwitchTab,
  ]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return commands;
    return commands.filter(
      (cmd) =>
        cmd.label.toLowerCase().includes(q) ||
        cmd.description.toLowerCase().includes(q) ||
        cmd.keywords.toLowerCase().includes(q)
    );
  }, [commands, query]);

  const clampedIndex = Math.min(activeIndex, Math.max(filtered.length - 1, 0));

  const execute = (cmd: PaletteCommand | undefined) => {
    if (!cmd || cmd.disabled) return;
    onClose();
    cmd.run();
  };

  return (
    <div
      className="tei-palette-backdrop"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
          view?.focus();
        }
      }}
    >
      <div
        className="tei-palette"
        role="dialog"
        aria-modal="true"
        aria-label="Quick-Tag Command Palette"
      >
        <div className="tei-palette-input-row">
          <input
            ref={inputRef}
            type="text"
            className="tei-palette-input"
            value={query}
            placeholder="Type a TEI tag or action (e.g., persName, choice, table, outline)…"
            aria-label="Filter TEI tags and commands"
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.preventDefault();
                onClose();
                view?.focus();
              } else if (e.key === "ArrowDown") {
                e.preventDefault();
                setActiveIndex((idx) =>
                  filtered.length === 0 ? 0 : (idx + 1) % filtered.length
                );
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setActiveIndex((idx) =>
                  filtered.length === 0
                    ? 0
                    : (idx - 1 + filtered.length) % filtered.length
                );
              } else if (e.key === "Enter") {
                e.preventDefault();
                execute(filtered[clampedIndex]);
              }
            }}
          />
          <kbd className="tei-palette-kbd">Esc</kbd>
        </div>

        <ul className="tei-palette-list" role="listbox">
          {filtered.length === 0 ? (
            <li className="tei-palette-empty">
              No matching TEI tags or commands.
            </li>
          ) : (
            filtered.map((cmd, idx) => {
              const isSelected = idx === clampedIndex;
              return (
                <li
                  key={cmd.id}
                  role="option"
                  aria-selected={isSelected}
                  aria-disabled={cmd.disabled || undefined}
                >
                  <button
                    type="button"
                    disabled={cmd.disabled}
                    className={`tei-palette-item ${isSelected ? "is-selected" : ""}`}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      execute(cmd);
                    }}
                  >
                    <span
                      className="tei-palette-item-tag"
                      style={
                        cmd.accentColor
                          ? { borderLeftColor: cmd.accentColor }
                          : undefined
                      }
                    >
                      {cmd.label}
                    </span>
                    <span className="tei-palette-item-desc">
                      {cmd.description}
                    </span>
                    <span className="tei-palette-item-meta">
                      {cmd.active && (
                        <span className="tei-palette-badge">✓ Active</span>
                      )}
                      <span className="tei-palette-group">{cmd.group}</span>
                    </span>
                  </button>
                </li>
              );
            })
          )}
        </ul>
      </div>
    </div>
  );
}
