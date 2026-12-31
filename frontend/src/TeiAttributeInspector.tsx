import { useState } from "react";
import type { EditorView } from "prosemirror-view";
import { TEI_TAG_MAP, type TeiAttrDefinition } from "./teiTagRegistry";
import type { SelectionSnapshot } from "./selectionUtils";
import {
  canDeleteNodeAt,
  deleteLineGroupAt,
  deleteNodeAt,
  removeTeiMark,
  setTeiBlockType,
  updateNodeAttr,
  updateTeiMarkAttr,
} from "./teiCommands";

interface TeiAttributeInspectorProps {
  view: EditorView | null;
  snapshot: SelectionSnapshot | null;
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

export function TeiAttributeInspector({
  view,
  snapshot,
}: TeiAttributeInspectorProps) {
  if (!view || !snapshot) return null;

  const activeMarkList = Object.values(snapshot.activeMarks);
  const milestoneDef = snapshot.selectedMilestone
    ? TEI_TAG_MAP[snapshot.selectedMilestone.name]
    : null;
  const divDef = TEI_TAG_MAP.div;
  const lgDef = TEI_TAG_MAP.lg;

  return (
    <aside className="tei-inspector" aria-label="TEI Tag Inspector">
      <div className="tei-inspector-title">Tag Inspector</div>

      {/* Selected Milestone (<pb/>, <lb/>) */}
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
                  {def.attrs.map((attrDef) => (
                    <AttrField
                      key={`${markInfo.name}-${markInfo.from}-${attrDef.name}`}
                      def={attrDef}
                      value={markInfo.attrs[attrDef.name] ?? ""}
                      onChange={(val) =>
                        updateTeiMarkAttr(view, markInfo, attrDef.name, val)
                      }
                    />
                  ))}
                </div>
              ) : (
                <div className="tei-inspector-empty-attrs">No attributes</div>
              )}
            </div>
          );
        })
      ) : (
        !snapshot.selectedMilestone && (
          <p className="tei-inspector-hint">
            Select text and click a tag in the toolbar to annotate it, or place
            your cursor inside any tagged span to edit its attributes.
          </p>
        )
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
              onClick={() => deleteLineGroupAt(view, snapshot.enclosingLg!.pos)}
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
