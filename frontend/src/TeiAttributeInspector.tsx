import { useMemo, useState } from "react";
import type { EditorView } from "prosemirror-view";
import { CHOICE_VARIANT_TAGS, type ChoiceVariant } from "./TeiSchema";
import { TEI_TAG_MAP, type TeiAttrDefinition } from "./teiTagRegistry";
import type { SelectionSnapshot } from "./selectionUtils";
import {
  AUTHORITY_KIND_MAP,
  generateUniqueXmlId,
  getAllAuthorityIds,
  getEntriesByKind,
  isValidXmlId,
  markNameToAuthorityKind,
  type AuthorityCollection,
  type AuthorityEntry,
  type AuthorityKind,
} from "./teiAuthorityUtils";
import {
  addTableColAfter,
  addTableRowAfter,
  canDeleteNodeAt,
  deleteContainerOrFallbackToP,
  deleteNodeAt,
  deleteTableCol,
  deleteTableRow,
  removeTeiMark,
  setTeiBlockType,
  toggleTableRowHeader,
  unwrapChoiceAt,
  updateNodeAttr,
  updateTeiMarkAttr,
} from "./teiCommands";

interface TeiAttributeInspectorProps {
  view: EditorView | null;
  snapshot: SelectionSnapshot | null;
  authorities: AuthorityCollection;
  onQuickAddAuthority: (entry: AuthorityEntry) => void;
  layout?: "sidebar" | "docked";
}

const CUSTOM_SENTINEL = "__custom__";

function AttrField({
  def,
  value,
  onChange,
}: {
  def: TeiAttrDefinition;
  value: string;
  onChange: (next: string) => void;
}) {
  const [customMode, setCustomMode] = useState(false);

  if (def.type === "select") {
    const options = def.options ?? [];
    const isPreset = options.some((opt) => opt.value === value);
    const showCustomInput =
      Boolean(def.allowCustom) && (customMode || (!isPreset && value !== ""));
    const selectValue = showCustomInput ? CUSTOM_SENTINEL : value;

    return (
      <div className="tei-inspector-field">
        <label className="tei-inspector-field">
          <span className="tei-inspector-label">{def.label}</span>
          <select
            className="tei-inspector-input"
            value={selectValue}
            onChange={(e) => {
              const next = e.target.value;
              if (next === CUSTOM_SENTINEL) {
                setCustomMode(true);
              } else {
                setCustomMode(false);
                onChange(next);
              }
            }}
          >
            {options.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
            {def.allowCustom && (
              <option value={CUSTOM_SENTINEL}>Custom…</option>
            )}
          </select>
        </label>
        {showCustomInput && (
          <input
            type="text"
            className="tei-inspector-input"
            value={value}
            placeholder={def.placeholder ?? "Enter custom value"}
            onChange={(e) => onChange(e.target.value)}
          />
        )}
      </div>
    );
  }

  return (
    <label className="tei-inspector-field">
      <span className="tei-inspector-label">{def.label}</span>
      <input
        type="text"
        className="tei-inspector-input"
        value={value}
        placeholder={def.placeholder}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}

function EntityRefField({
  def,
  value,
  markText,
  kind,
  authorities,
  onChange,
  onQuickAddAuthority,
}: {
  def: TeiAttrDefinition;
  value: string;
  markText: string;
  kind: AuthorityKind;
  authorities: AuthorityCollection;
  onChange: (next: string) => void;
  onQuickAddAuthority: (entry: AuthorityEntry) => void;
}) {
  const [isOpen, setIsOpen] = useState(false);

  const cfg = AUTHORITY_KIND_MAP[kind];
  const entries = getEntriesByKind(authorities, kind);
  const allIds = useMemo(() => getAllAuthorityIds(authorities), [authorities]);

  const query = value.trim().replace(/^#+/, "").toLowerCase();
  const suggestions = useMemo(() => {
    if (!query) return entries;
    return entries.filter(
      (e) =>
        e.id.toLowerCase().includes(query) ||
        e.name.toLowerCase().includes(query) ||
        e.note.toLowerCase().includes(query)
    );
  }, [entries, query]);

  const trimmedVal = value.trim();
  const isLocalHashRef = trimmedVal.startsWith("#") && trimmedVal.length > 1;
  const localRefId = isLocalHashRef ? trimmedVal.slice(1) : "";
  const resolvedEntry = isLocalHashRef
    ? entries.find((e) => e.id === localRefId) ?? null
    : null;
  const unresolvedValidId =
    isLocalHashRef && !resolvedEntry && isValidXmlId(localRefId) && !allIds.has(localRefId);

  const handleQuickAddFromText = () => {
    const label = markText.trim();
    if (!label) return;
    const id = generateUniqueXmlId(label, allIds, kind);
    onQuickAddAuthority({ kind, id, name: label, note: "" });
    onChange(`#${id}`);
    setIsOpen(false);
  };

  const handleCreateUnresolvedRef = () => {
    if (!unresolvedValidId) return;
    onQuickAddAuthority({
      kind,
      id: localRefId,
      name: markText.trim() || localRefId,
      note: "",
    });
  };

  return (
    <div className="tei-inspector-field tei-ref-combobox">
      <label className="tei-inspector-field">
        <span className="tei-inspector-label">{def.label}</span>
        <input
          type="text"
          className="tei-inspector-input tei-mono-input"
          value={value}
          placeholder={def.placeholder}
          role="combobox"
          aria-expanded={isOpen && suggestions.length > 0}
          aria-autocomplete="list"
          onFocus={() => setIsOpen(true)}
          onBlur={() => setIsOpen(false)}
          onChange={(e) => {
            onChange(e.target.value);
            setIsOpen(true);
          }}
        />
      </label>

      {isOpen && suggestions.length > 0 && (
        <ul className="tei-ref-dropdown" role="listbox" aria-label={`${cfg.pluralLabel} suggestions`}>
          {suggestions.slice(0, 8).map((entry) => (
            <li key={entry.id} role="option" aria-selected={trimmedVal === `#${entry.id}`}>
              <button
                type="button"
                className={`tei-ref-option ${trimmedVal === `#${entry.id}` ? "is-selected" : ""}`}
                onMouseDown={(e) => {
                  e.preventDefault();
                  onChange(`#${entry.id}`);
                  setIsOpen(false);
                }}
              >
                <span className="tei-ref-option-name">{entry.name}</span>
                <code className="tei-ref-option-id">#{entry.id}</code>
              </button>
            </li>
          ))}
        </ul>
      )}

      {resolvedEntry && (
        <div className="tei-ref-status is-resolved">
          ✓ {resolvedEntry.name}
          {resolvedEntry.note ? ` — ${resolvedEntry.note}` : ""}
        </div>
      )}

      {isLocalHashRef && !resolvedEntry && (
        <div className="tei-ref-status is-unresolved">
          <span>
            ⚠ <code>#{localRefId}</code> not in <code>&lt;{cfg.listTag}&gt;</code>
          </span>
          {unresolvedValidId && (
            <button
              type="button"
              className="tei-ref-quickadd-btn"
              onClick={handleCreateUnresolvedRef}
            >
              + Create #{localRefId}
            </button>
          )}
        </div>
      )}

      {!trimmedVal && markText.trim() && (
        <button
          type="button"
          className="tei-ref-quickadd-btn"
          onClick={handleQuickAddFromText}
          title={`Add "${markText.trim()}" to <${cfg.listTag}> and link @ref`}
        >
          + Add &ldquo;{markText.trim()}&rdquo; to &lt;{cfg.listTag}&gt;
        </button>
      )}
    </div>
  );
}

export function TeiAttributeInspector({
  view,
  snapshot,
  authorities,
  onQuickAddAuthority,
  layout = "sidebar",
}: TeiAttributeInspectorProps) {
  if (!view || !snapshot) return null;

  const activeMarkList = Object.values(snapshot.activeMarks);
  const milestoneDef = snapshot.selectedMilestone
    ? TEI_TAG_MAP[snapshot.selectedMilestone.name]
    : null;
  const choiceDef = TEI_TAG_MAP.choice;
  const divDef = TEI_TAG_MAP.div;
  const lgDef = TEI_TAG_MAP.lg;
  const listDef = TEI_TAG_MAP.list;
  const spDef = TEI_TAG_MAP.sp;

  const choiceVariant: ChoiceVariant =
    snapshot.selectedChoice &&
    snapshot.selectedChoice.attrs.variant in CHOICE_VARIANT_TAGS
      ? (snapshot.selectedChoice.attrs.variant as ChoiceVariant)
      : "sic-corr";
  const choiceTags = CHOICE_VARIANT_TAGS[choiceVariant];

  let spSpeakerText = "";
  if (snapshot.enclosingSp) {
    const spNode = view.state.doc.nodeAt(snapshot.enclosingSp.pos);
    if (spNode && spNode.firstChild?.type.name === "speaker") {
      spSpeakerText = spNode.firstChild.textContent.trim();
    }
  }

  return (
    <aside
      className={`tei-inspector ${layout === "docked" ? "is-docked" : ""}`}
      aria-label="TEI Tag Inspector"
    >
      <div className="tei-inspector-title">Tag Inspector</div>

      {/* Selected Dual-Reading <choice> */}
      {snapshot.selectedChoice && (
        <div className="tei-inspector-card">
          <div className="tei-inspector-card-header">
            <span
              className="tei-inspector-tag"
              style={{ borderColor: choiceDef?.accentColor ?? "#0072B2" }}
            >
              &lt;choice&gt;
            </span>
            <div className="tei-inspector-card-actions">
              <button
                type="button"
                className="tei-inspector-action"
                onClick={() =>
                  unwrapChoiceAt(view, snapshot.selectedChoice!.pos)
                }
                title={`Replace <choice> with its <${choiceTags.primaryTag}> text`}
              >
                Unwrap
              </button>
              <button
                type="button"
                className="tei-inspector-remove"
                onClick={() => deleteNodeAt(view, snapshot.selectedChoice!.pos)}
              >
                Delete
              </button>
            </div>
          </div>
          <div className="tei-inspector-fields">
            <label className="tei-inspector-field">
              <span className="tei-inspector-label">Pair type</span>
              <select
                className="tei-inspector-input"
                value={choiceVariant}
                onChange={(e) =>
                  updateNodeAttr(
                    view,
                    snapshot.selectedChoice!.pos,
                    "variant",
                    e.target.value
                  )
                }
              >
                {(
                  Object.entries(CHOICE_VARIANT_TAGS) as [
                    ChoiceVariant,
                    { primaryTag: string; secondaryTag: string; label: string },
                  ][]
                ).map(([key, info]) => (
                  <option key={key} value={key}>
                    {info.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="tei-inspector-field">
              <span className="tei-inspector-label">
                &lt;{choiceTags.primaryTag}&gt;
              </span>
              <input
                type="text"
                className="tei-inspector-input"
                value={snapshot.selectedChoice.attrs.primary ?? ""}
                placeholder={`Original / source reading (<${choiceTags.primaryTag}>)`}
                onChange={(e) =>
                  updateNodeAttr(
                    view,
                    snapshot.selectedChoice!.pos,
                    "primary",
                    e.target.value
                  )
                }
              />
            </label>
            <label className="tei-inspector-field">
              <span className="tei-inspector-label">
                &lt;{choiceTags.secondaryTag}&gt;
              </span>
              <input
                type="text"
                className="tei-inspector-input"
                value={snapshot.selectedChoice.attrs.secondary ?? ""}
                placeholder={`Normalized / corrected reading (<${choiceTags.secondaryTag}>)`}
                onChange={(e) =>
                  updateNodeAttr(
                    view,
                    snapshot.selectedChoice!.pos,
                    "secondary",
                    e.target.value
                  )
                }
              />
            </label>
          </div>
        </div>
      )}

      {/* Selected Milestone (<pb/>, <lb/>, <gap/>) */}
      {snapshot.selectedMilestone && milestoneDef && (
        <div className="tei-inspector-card">
          <div className="tei-inspector-card-header">
            <span
              className="tei-inspector-tag"
              style={{ borderColor: milestoneDef.accentColor }}
            >
              &lt;{milestoneDef.name}/&gt;
            </span>
            <button
              type="button"
              className="tei-inspector-remove"
              onClick={() => deleteNodeAt(view, snapshot.selectedMilestone!.pos)}
            >
              Delete
            </button>
          </div>
          <div className="tei-inspector-fields">
            {milestoneDef.attrs.map((attrDef) => (
              <AttrField
                key={attrDef.name}
                def={attrDef}
                value={snapshot.selectedMilestone!.attrs[attrDef.name] ?? ""}
                onChange={(val) =>
                  updateNodeAttr(view, snapshot.selectedMilestone!.pos, attrDef.name, val)
                }
              />
            ))}
          </div>
        </div>
      )}

      {/* Active Inline Marks */}
      {activeMarkList.length > 0 ? (
        activeMarkList.map((markInfo) => {
          const def = TEI_TAG_MAP[markInfo.name];
          if (!def) return null;
          const authorityKind = markNameToAuthorityKind(markInfo.name);
          return (
            <div key={markInfo.name} className="tei-inspector-card">
              <div className="tei-inspector-card-header">
                <span
                  className="tei-inspector-tag"
                  style={{ borderColor: def.accentColor }}
                >
                  &lt;{def.name}&gt;
                </span>
                <button
                  type="button"
                  className="tei-inspector-remove"
                  onClick={() => removeTeiMark(view, markInfo)}
                >
                  Remove
                </button>
              </div>
              {def.attrs.length > 0 ? (
                <div className="tei-inspector-fields">
                  {def.attrs.map((attrDef) =>
                    authorityKind && attrDef.name === "ref" ? (
                      <EntityRefField
                        key={`${markInfo.name}-${markInfo.from}-${attrDef.name}`}
                        def={attrDef}
                        value={markInfo.attrs[attrDef.name] ?? ""}
                        markText={markInfo.text}
                        kind={authorityKind}
                        authorities={authorities}
                        onChange={(val) =>
                          updateTeiMarkAttr(view, markInfo, attrDef.name, val)
                        }
                        onQuickAddAuthority={onQuickAddAuthority}
                      />
                    ) : (
                      <AttrField
                        key={`${markInfo.name}-${markInfo.from}-${attrDef.name}`}
                        def={attrDef}
                        value={markInfo.attrs[attrDef.name] ?? ""}
                        onChange={(val) =>
                          updateTeiMarkAttr(view, markInfo, attrDef.name, val)
                        }
                      />
                    )
                  )}
                </div>
              ) : (
                <div className="tei-inspector-empty-attrs">No attributes</div>
              )}
            </div>
          );
        })
      ) : (
        !snapshot.selectedMilestone &&
        !snapshot.selectedChoice && (
          <p className="tei-inspector-hint">
            Select text and click a tag in the toolbar to annotate it, or place
            your cursor inside any tagged span to edit its attributes.
          </p>
        )
      )}

      {/* Active Paragraph (<p @xml:lang>) */}
      {snapshot.activeBlock?.name === "p" && TEI_TAG_MAP.p && (
        <div className="tei-inspector-card">
          <div className="tei-inspector-card-header">
            <span className="tei-inspector-tag">&lt;p&gt;</span>
          </div>
          <div className="tei-inspector-fields">
            {TEI_TAG_MAP.p.attrs.map((attrDef) => (
              <AttrField
                key={`${snapshot.activeBlock!.pos}-${attrDef.name}`}
                def={attrDef}
                value={snapshot.activeBlock!.attrs[attrDef.name] ?? ""}
                onChange={(val) =>
                  updateNodeAttr(
                    view,
                    snapshot.activeBlock!.pos,
                    attrDef.name,
                    val
                  )
                }
              />
            ))}
          </div>
        </div>
      )}

      {/* Active Block Quote */}
      {snapshot.activeBlock?.name === "quote" && TEI_TAG_MAP.quote && (
        <div className="tei-inspector-card">
          <div className="tei-inspector-card-header">
            <span
              className="tei-inspector-tag"
              style={{ borderColor: TEI_TAG_MAP.quote.accentColor }}
            >
              block &lt;quote&gt;
            </span>
            <button
              type="button"
              className="tei-inspector-remove"
              onClick={() => setTeiBlockType(view, "p")}
            >
              Convert to &lt;p&gt;
            </button>
          </div>
          <div className="tei-inspector-fields">
            {TEI_TAG_MAP.quote.attrs.map((attrDef) => (
              <AttrField
                key={`${snapshot.activeBlock!.pos}-${attrDef.name}`}
                def={attrDef}
                value={snapshot.activeBlock!.attrs[attrDef.name] ?? ""}
                onChange={(val) =>
                  updateNodeAttr(
                    view,
                    snapshot.activeBlock!.pos,
                    attrDef.name,
                    val
                  )
                }
              />
            ))}
          </div>
        </div>
      )}

      {/* Enclosing <lg> */}
      {snapshot.enclosingLg && lgDef && (
        <div className="tei-inspector-card">
          <div className="tei-inspector-card-header">
            <span className="tei-inspector-tag">&lt;lg&gt;</span>
            <button
              type="button"
              className="tei-inspector-remove"
              onClick={() =>
                deleteContainerOrFallbackToP(view, snapshot.enclosingLg!.pos)
              }
              title="Remove this line group"
            >
              Remove
            </button>
          </div>
          <div className="tei-inspector-fields">
            {lgDef.attrs.map((attrDef) => (
              <AttrField
                key={`${snapshot.enclosingLg!.pos}-${attrDef.name}`}
                def={attrDef}
                value={snapshot.enclosingLg!.attrs[attrDef.name] ?? ""}
                onChange={(val) =>
                  updateNodeAttr(view, snapshot.enclosingLg!.pos, attrDef.name, val)
                }
              />
            ))}
          </div>
        </div>
      )}

      {/* Enclosing <list> */}
      {snapshot.enclosingList && listDef && (
        <div className="tei-inspector-card">
          <div className="tei-inspector-card-header">
            <span className="tei-inspector-tag">&lt;list&gt;</span>
            <button
              type="button"
              className="tei-inspector-remove"
              onClick={() =>
                deleteContainerOrFallbackToP(view, snapshot.enclosingList!.pos)
              }
              title="Remove this list"
            >
              Remove
            </button>
          </div>
          <div className="tei-inspector-fields">
            {listDef.attrs.map((attrDef) => (
              <AttrField
                key={`${snapshot.enclosingList!.pos}-${attrDef.name}`}
                def={attrDef}
                value={snapshot.enclosingList!.attrs[attrDef.name] ?? ""}
                onChange={(val) =>
                  updateNodeAttr(
                    view,
                    snapshot.enclosingList!.pos,
                    attrDef.name,
                    val
                  )
                }
              />
            ))}
          </div>
        </div>
      )}

      {/* Enclosing <table> */}
      {snapshot.enclosingTable && (
        <div className="tei-inspector-card">
          <div className="tei-inspector-card-header">
            <span className="tei-inspector-tag">&lt;table&gt;</span>
            <button
              type="button"
              className="tei-inspector-remove"
              onClick={() =>
                deleteContainerOrFallbackToP(view, snapshot.enclosingTable!.pos)
              }
              title="Remove this table"
            >
              Remove
            </button>
          </div>
          <div className="tei-inspector-fields">
            <div className="tei-table-meta">
              Row {snapshot.enclosingTable.rowIndex + 1} of{" "}
              {snapshot.enclosingTable.rowCount} · Col{" "}
              {snapshot.enclosingTable.colIndex + 1} of{" "}
              {snapshot.enclosingTable.colCount}
            </div>
            <div className="tei-table-actions">
              <button
                type="button"
                className="tei-inspector-action"
                onClick={() =>
                  addTableRowAfter(view, snapshot.enclosingTable!)
                }
              >
                + Row
              </button>
              <button
                type="button"
                className="tei-inspector-action"
                disabled={snapshot.enclosingTable.rowCount <= 1}
                onClick={() => deleteTableRow(view, snapshot.enclosingTable!)}
              >
                − Row
              </button>
              <button
                type="button"
                className="tei-inspector-action"
                onClick={() =>
                  addTableColAfter(view, snapshot.enclosingTable!)
                }
              >
                + Col
              </button>
              <button
                type="button"
                className="tei-inspector-action"
                disabled={snapshot.enclosingTable.colCount <= 1}
                onClick={() => deleteTableCol(view, snapshot.enclosingTable!)}
              >
                − Col
              </button>
            </div>
            <label className="tei-entity-checkbox">
              <input
                type="checkbox"
                checked={snapshot.enclosingTable.rowRole === "label"}
                onChange={() =>
                  toggleTableRowHeader(view, snapshot.enclosingTable!)
                }
              />
              <span>
                Header row (<code>@role=&quot;label&quot;</code>)
              </span>
            </label>
          </div>
        </div>
      )}

      {/* Enclosing <sp> */}
      {snapshot.enclosingSp && spDef && (
        <div className="tei-inspector-card">
          <div className="tei-inspector-card-header">
            <span
              className="tei-inspector-tag"
              style={{ borderColor: spDef.accentColor }}
            >
              &lt;sp&gt;
            </span>
            <button
              type="button"
              className="tei-inspector-remove"
              onClick={() =>
                deleteContainerOrFallbackToP(view, snapshot.enclosingSp!.pos)
              }
              title="Remove this speech"
            >
              Remove
            </button>
          </div>
          <div className="tei-inspector-fields">
            {spDef.attrs.map((attrDef) =>
              attrDef.name === "who" ? (
                <EntityRefField
                  key={`${snapshot.enclosingSp!.pos}-${attrDef.name}`}
                  def={attrDef}
                  value={snapshot.enclosingSp!.attrs[attrDef.name] ?? ""}
                  markText={spSpeakerText}
                  kind="person"
                  authorities={authorities}
                  onChange={(val) =>
                    updateNodeAttr(
                      view,
                      snapshot.enclosingSp!.pos,
                      attrDef.name,
                      val
                    )
                  }
                  onQuickAddAuthority={onQuickAddAuthority}
                />
              ) : (
                <AttrField
                  key={`${snapshot.enclosingSp!.pos}-${attrDef.name}`}
                  def={attrDef}
                  value={snapshot.enclosingSp!.attrs[attrDef.name] ?? ""}
                  onChange={(val) =>
                    updateNodeAttr(
                      view,
                      snapshot.enclosingSp!.pos,
                      attrDef.name,
                      val
                    )
                  }
                />
              )
            )}
          </div>
        </div>
      )}

      {/* Enclosing <div> */}
      {snapshot.enclosingDiv && divDef && (
        <div className="tei-inspector-card">
          <div className="tei-inspector-card-header">
            <span className="tei-inspector-tag">&lt;div&gt;</span>
            {canDeleteNodeAt(view, snapshot.enclosingDiv.pos) && (
              <button
                type="button"
                className="tei-inspector-remove"
                onClick={() => deleteNodeAt(view, snapshot.enclosingDiv!.pos)}
                title="Remove this section"
              >
                Remove
              </button>
            )}
          </div>
          <div className="tei-inspector-fields">
            {divDef.attrs.map((attrDef) => (
              <AttrField
                key={`${snapshot.enclosingDiv!.pos}-${attrDef.name}`}
                def={attrDef}
                value={snapshot.enclosingDiv!.attrs[attrDef.name] ?? ""}
                onChange={(val) =>
                  updateNodeAttr(view, snapshot.enclosingDiv!.pos, attrDef.name, val)
                }
              />
            ))}
          </div>
        </div>
      )}
    </aside>
  );
}
