import type { Node } from "prosemirror-model";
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

  const { state } = view;
  const insertPos = state.selection.to;
  const node = nodeType.create(attrs);
  const tr = state.tr.insert(insertPos, node);
  tr.setSelection(TextSelection.create(tr.doc, insertPos + node.nodeSize));
  view.dispatch(tr.scrollIntoView());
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

export function canDeleteNodeAt(view: EditorView, pos: number): boolean {
  const $pos = view.state.doc.resolve(pos);
  const index = $pos.index();
  return $pos.parent.canReplace(index, index + 1);
}

export function deleteNodeAt(view: EditorView, pos: number) {
  const node = view.state.doc.nodeAt(pos);
  if (!node) return;

  const tr = view.state.tr.delete(pos, pos + node.nodeSize).scrollIntoView();
  view.dispatch(tr);
  view.focus();
}

export function deleteLineGroupAt(view: EditorView, pos: number) {
  const node = view.state.doc.nodeAt(pos);
  if (!node) return;

  if (canDeleteNodeAt(view, pos)) {
    deleteNodeAt(view, pos);
    return;
  }

  // If <lg> is the sole body block inside <div>, replace it with an empty <p> to keep valid TEI
  const tr = view.state.tr.replaceWith(
    pos,
    pos + node.nodeSize,
    teiSchema.nodes.p.create()
  );
  tr.setSelection(TextSelection.create(tr.doc, pos + 1));
  view.dispatch(tr.scrollIntoView());
  view.focus();
}

export function setTeiBlockType(
  view: EditorView,
  blockName: "p" | "head" | "block_quote" | "l"
) {
  const nodeType = teiSchema.nodes[blockName];
  if (!nodeType) return;

  setBlockType(nodeType)(view.state, view.dispatch);
  view.focus();
}

export function canToggleHead(view: EditorView): boolean {
  const { $from } = view.state.selection;
  if ($from.depth < 2) return false;

  const currentBlockName = $from.parent.type.name;
  const parentContainer = $from.node($from.depth - 1);
  if (currentBlockName === "head") {
    const revertTarget = parentContainer.type.name === "lg" ? teiSchema.nodes.l : teiSchema.nodes.p;
    return setBlockType(revertTarget)(view.state);
  }

  if (setBlockType(teiSchema.nodes.head)(view.state)) {
    return true;
  }

  // Allow converting the sole <p>/<l> at the start of a <div> or <lg> by adding a trailing block
  const indexInParent = $from.index($from.depth - 1);
  return (
    indexInParent === 0 &&
    parentContainer.childCount === 1 &&
    (parentContainer.type.name === "div" || parentContainer.type.name === "lg")
  );
}

export function toggleTeiBlockType(
  view: EditorView,
  blockName: "head" | "block_quote"
) {
  const { state } = view;
  const { $from } = state.selection;
  if ($from.depth < 2) return;

  const currentBlockName = $from.parent.type.name;
  const parentContainer = $from.node($from.depth - 1);

  if (blockName === "head") {
    if (currentBlockName === "head") {
      const revertTarget = parentContainer.type.name === "lg" ? "l" : "p";
      setTeiBlockType(view, revertTarget);
      return;
    }

    if (setBlockType(teiSchema.nodes.head)(state, view.dispatch)) {
      view.focus();
      return;
    }

    // Solo <p> in <div> or solo <l> in <lg>: append an empty sibling block first so <head> is valid
    const indexInParent = $from.index($from.depth - 1);
    if (
      indexInParent === 0 &&
      parentContainer.childCount === 1 &&
      (parentContainer.type.name === "div" || parentContainer.type.name === "lg")
    ) {
      const trailingNode =
        parentContainer.type.name === "lg"
          ? teiSchema.nodes.l.create()
          : teiSchema.nodes.p.create();
      const tr = state.tr;
      tr.insert($from.after(), trailingNode);
      tr.setNodeMarkup($from.before(), teiSchema.nodes.head);
      view.dispatch(tr.scrollIntoView());
      view.focus();
    }
    return;
  }

  const targetName = currentBlockName === blockName ? "p" : blockName;
  setTeiBlockType(view, targetName);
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

/**
 * Counts how many tagged spans reference each "#xml-id" per entity mark type in the manuscript.
 * Returns a map keyed by `${markName}:#${id}` -> count.
 */
export function countEntityRefsInDoc(doc: Node): Record<string, number> {
  const counts: Record<string, number> = {};
  const entityMarks = new Set(["persName", "placeName", "orgName"]);

  doc.descendants((node) => {
    if (!node.isText) return;
    for (const mark of node.marks) {
      if (!entityMarks.has(mark.type.name)) continue;
      const ref = typeof mark.attrs.ref === "string" ? mark.attrs.ref.trim() : "";
      if (!ref.startsWith("#")) continue;
      const key = `${mark.type.name}:${ref}`;
      counts[key] = (counts[key] ?? 0) + 1;
    }
  });

  return counts;
}

/**
 * Updates all references to `#oldId` -> `#newId` on a given entity mark type across the manuscript.
 * Returns the number of text spans updated.
 */
export function renameEntityRefsInDoc(
  view: EditorView,
  markName: "persName" | "placeName" | "orgName",
  oldId: string,
  newId: string
): number {
  const markType = teiSchema.marks[markName];
  if (!markType || oldId === newId) return 0;

  const oldRef = `#${oldId}`;
  const newRef = `#${newId}`;
  const { tr, doc } = view.state;
  let updatedCount = 0;

  doc.descendants((node, pos) => {
    if (!node.isText) return;
    const existing = markType.isInSet(node.marks);
    if (!existing || existing.attrs.ref !== oldRef) return;

    const from = pos;
    const to = pos + node.nodeSize;
    tr.removeMark(from, to, markType);
    tr.addMark(from, to, markType.create({ ...existing.attrs, ref: newRef }));
    updatedCount++;
  });

  if (updatedCount > 0) {
    view.dispatch(tr);
  }
  return updatedCount;
}
