import { TextSelection } from "prosemirror-state";
import type { EditorView } from "prosemirror-view";
import type { SelectionSnapshot } from "./selectionUtils";
import type { OutlineItem } from "./outlineUtils";
import { insertNewDiv } from "./teiCommands";

interface TeiOutlineSidebarProps {
  view: EditorView | null;
  snapshot: SelectionSnapshot | null;
  items: OutlineItem[];
  onClose: () => void;
}

export function TeiOutlineSidebar({
  view,
  snapshot,
  items,
  onClose,
}: TeiOutlineSidebarProps) {
  if (!view) return null;

  const activeDivPos = snapshot?.enclosingDiv?.pos ?? null;

  const jumpToSection = (item: OutlineItem) => {
    const { doc } = view.state;
    const targetPos = Math.min(Math.max(item.pos + 2, 1), doc.content.size - 1);
    const tr = view.state.tr.setSelection(
      TextSelection.near(doc.resolve(targetPos))
    );
    view.dispatch(tr.scrollIntoView());
    view.focus();
  };

  return (
    <aside className="tei-outline" aria-label="Document Outline">
      <div className="tei-outline-header">
        <span className="tei-inspector-title">Outline ({items.length})</span>
        <div className="tei-outline-header-actions">
          <button
            type="button"
            className="tei-inspector-action"
            disabled={!snapshot?.enclosingDiv}
            onMouseDown={(e) => {
              e.preventDefault();
              insertNewDiv(view);
            }}
            title="Insert a new <div> section after the current section"
          >
            + Section
          </button>
          <button
            type="button"
            className="tei-outline-close"
            onClick={onClose}
            aria-label="Hide document outline"
            title="Hide outline"
          >
            ×
          </button>
        </div>
      </div>

      {items.length === 0 ? (
        <p className="tei-inspector-hint">No sections yet.</p>
      ) : (
        <ol className="tei-outline-list">
          {items.map((item, idx) => {
            const isActive = activeDivPos === item.pos;
            return (
              <li
                key={`${item.pos}-${idx}`}
                className="tei-outline-item"
                style={{ paddingLeft: `${Math.min(item.depth, 4) * 12}px` }}
              >
                <button
                  type="button"
                  className={`tei-outline-btn ${isActive ? "is-active" : ""}`}
                  aria-current={isActive ? "location" : undefined}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    jumpToSection(item);
                  }}
                  title={
                    item.divType
                      ? `<div type="${item.divType}"> — ${item.title}`
                      : `<div> — ${item.title}`
                  }
                >
                  <span
                    className={`tei-outline-title ${!item.hasHead ? "is-untitled" : ""}`}
                  >
                    {item.title}
                  </span>
                  {item.divType && (
                    <span className="tei-outline-type">{item.divType}</span>
                  )}
                </button>
              </li>
            );
          })}
        </ol>
      )}
    </aside>
  );
}
