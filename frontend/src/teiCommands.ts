import { setBlockType, toggleMark } from "prosemirror-commands";
import { NodeSelection, TextSelection } from "prosemirror-state";
import type { EditorView } from "prosemirror-view";
import { teiSchema } from "./TeiSchema";
import { TEI_TAG_MAP } from "./teiTagRegistry";
import type { ActiveMarkInfo, SelectionSnapshot } from "./selectionUtils";

export function toggleTeiMark(
  view: EditorView,
  markName: string,
  snapshot: SelectionSnapshot
) {
  const markType = teiSchema.marks[markName];
  if (!markType) return;

  const active = snapshot.activeMarks[markName];
  if (active && !snapshot.hasSelection && active.from < active.to) {
    // Cursor is inside an existing mark with no selection: remove the entire span
    const tr = view.state.tr.removeMark(active.from, active.to, markType);
    view.dispatch(tr.scrollIntoView());
    view.focus();
    return;
  }

  const defaultAttrs = TEI_TAG_MAP[markName]?.defaultAttrs;
  toggleMark(markType, defaultAttrs)(view.state, view.dispatch);
  view.focus();
}

export function updateTeiMarkAttr(
  view: EditorView,
  markInfo: ActiveMarkInfo,
  attrName: string,
  value: string
) {
  const markType = teiSchema.marks[markInfo.name];
  if (!markType) return;

  const nextAttrs = { ...markInfo.attrs, [attrName]: value };
  const nextMark = markType.create(nextAttrs);
  const { tr } = view.state;

  if (markInfo.from < markInfo.to) {
    tr.removeMark(markInfo.from, markInfo.to, markType);
    tr.addMark(markInfo.from, markInfo.to, nextMark);
  } else {
    tr.removeStoredMark(markType);
    tr.addStoredMark(nextMark);
  }

  view.dispatch(tr);
}

export function removeTeiMark(view: EditorView, markInfo: ActiveMarkInfo) {
  const markType = teiSchema.marks[markInfo.name];
  if (!markType) return;

  const { tr } = view.state;
  if (markInfo.from < markInfo.to) {
    tr.removeMark(markInfo.from, markInfo.to, markType);
  } else {
    tr.removeStoredMark(markType);
  }

  view.dispatch(tr);
  view.focus();
}

export function insertTeiMilestone(
  view: EditorView,
  milestoneName: "lb" | "pb",
  attrs: Record<string, string> = {}
) {
  const nodeType = teiSchema.nodes[milestoneName];
  if (!nodeType) return;

  const node = nodeType.create(attrs);
  const tr = view.state.tr.replaceSelectionWith(node).scrollIntoView();
  view.dispatch(tr);
  view.focus();
}

export function updateNodeAttr(
  view: EditorView,
  pos: number,
  attrName: string,
  value: string
) {
  const node = view.state.doc.nodeAt(pos);
  if (!node) return;

  const tr = view.state.tr.setNodeMarkup(pos, undefined, {
    ...node.attrs,
    [attrName]: value,
  });
  view.dispatch(tr);
}

export function deleteNodeAt(view: EditorView, pos: number) {
  const node = view.state.doc.nodeAt(pos);
  if (!node) return;

  const tr = view.state.tr.delete(pos, pos + node.nodeSize).scrollIntoView();
  view.dispatch(tr);
  view.focus();
}

export function setTeiBlockType(
  view: EditorView,
  blockName: "p" | "head" | "quote"
) {
  const nodeType = teiSchema.nodes[blockName];
  if (!nodeType) return;

  setBlockType(nodeType)(view.state, view.dispatch);
  view.focus();
}

export function canInsertLineGroup(view: EditorView): boolean {
  const { $from } = view.state.selection;
  for (let d = $from.depth; d >= 1; d--) {
    if ($from.node(d).type.name === "div" && d + 1 <= $from.depth) {
      const insertIndex = $from.index(d) + 1;
      return $from.node(d).canReplaceWith(insertIndex, insertIndex, teiSchema.nodes.lg);
    }
  }
  return false;
}

export function insertLineGroup(view: EditorView) {
  const { $from } = view.state.selection;
  for (let d = $from.depth; d >= 1; d--) {
    if ($from.node(d).type.name === "div" && d + 1 <= $from.depth) {
      const insertIndex = $from.index(d) + 1;
      if (!$from.node(d).canReplaceWith(insertIndex, insertIndex, teiSchema.nodes.lg)) {
        return;
      }
      const insertPos = $from.after(d + 1);
      const lgNode = teiSchema.nodes.lg.create({ type: "stanza" }, [
        teiSchema.nodes.l.create(),
      ]);
      const tr = view.state.tr.insert(insertPos, lgNode);
      tr.setSelection(TextSelection.create(tr.doc, insertPos + 2));
      view.dispatch(tr.scrollIntoView());
      view.focus();
      return;
    }
  }
}

export function insertNewDiv(view: EditorView) {
  const { $from } = view.state.selection;
  // Find nearest enclosing <div> and insert a sibling <div> right after it
  for (let d = $from.depth; d >= 1; d--) {
    if ($from.node(d).type.name === "div") {
      const insertPos = $from.after(d);
      const divNode = teiSchema.nodes.div.create({ type: "section" }, [
        teiSchema.nodes.head.create(null, teiSchema.text("New Section")),
        teiSchema.nodes.p.create(),
      ]);
      const tr = view.state.tr.insert(insertPos, divNode);
      // Place cursor at start of the new <head>
      tr.setSelection(TextSelection.create(tr.doc, insertPos + 2));
      view.dispatch(tr.scrollIntoView());
      view.focus();
      return;
    }
  }
}

export function selectBreadcrumbNode(
  view: EditorView,
  pos: number,
  kind: "block" | "mark" | "milestone"
) {
  const { doc } = view.state;
  if (kind === "milestone") {
    const tr = view.state.tr.setSelection(NodeSelection.create(doc, pos));
    view.dispatch(tr.scrollIntoView());
    view.focus();
    return;
  }

  const resolvedPos = Math.min(Math.max(pos + 1, 1), doc.content.size - 1);
  const tr = view.state.tr.setSelection(
    TextSelection.near(doc.resolve(resolvedPos))
  );
  view.dispatch(tr.scrollIntoView());
  view.focus();
}
