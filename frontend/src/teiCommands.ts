import type { Node } from "prosemirror-model";
import { setBlockType, toggleMark } from "prosemirror-commands";
import { NodeSelection, TextSelection } from "prosemirror-state";
import type { EditorView } from "prosemirror-view";
import { teiSchema } from "./TeiSchema";
import { TEI_TAG_MAP } from "./teiTagRegistry";
import type {
  ActiveMarkInfo,
  EnclosingTableInfo,
  SelectionSnapshot,
} from "./selectionUtils";

export function toggleTeiMark(
  view: EditorView,
  markName: string,
  snapshot: SelectionSnapshot
) {
  const markType = teiSchema.marks[markName];
  if (!markType) return;

  const active = snapshot.activeMarks[markName];
  if (active && !snapshot.hasSelection && active.from < active.to) {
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
  milestoneName: "lb" | "pb" | "gap",
  attrs?: Record<string, string>
) {
  const nodeType = teiSchema.nodes[milestoneName];
  if (!nodeType) return;

  const { state } = view;
  const insertPos = state.selection.to;
  const resolvedAttrs = attrs ?? TEI_TAG_MAP[milestoneName]?.defaultAttrs ?? {};
  const node = nodeType.create(resolvedAttrs);
  const tr = state.tr.insert(insertPos, node);

  if (milestoneName === "gap") {
    // Select the new <gap/> immediately so the Tag Inspector opens for @reason/@quantity/@unit
    tr.setSelection(NodeSelection.create(tr.doc, insertPos));
  } else {
    tr.setSelection(TextSelection.create(tr.doc, insertPos + node.nodeSize));
  }
  view.dispatch(tr.scrollIntoView());
  view.focus();
}

export function insertOrWrapChoice(view: EditorView) {
  const { state } = view;
  const { from, to, empty, $from } = state.selection;
  if (
    !$from.parent.isTextblock ||
    !$from.parent.canReplaceWith(
      $from.index(),
      $from.index(),
      teiSchema.nodes.choice
    )
  ) {
    return;
  }

  const primary = empty ? "" : state.doc.textBetween(from, to, " ");
  const choiceNode = teiSchema.nodes.choice.create({
    variant: "sic-corr",
    primary,
    secondary: "",
  });

  const tr = empty
    ? state.tr.insert(from, choiceNode)
    : state.tr.replaceWith(from, to, choiceNode);
  tr.setSelection(NodeSelection.create(tr.doc, from));
  view.dispatch(tr.scrollIntoView());
  view.focus();
}

export function unwrapChoiceAt(view: EditorView, pos: number) {
  const node = view.state.doc.nodeAt(pos);
  if (!node || node.type.name !== "choice") return;

  const primary = String(node.attrs.primary ?? "");
  const tr = primary
    ? view.state.tr.replaceWith(pos, pos + node.nodeSize, teiSchema.text(primary))
    : view.state.tr.delete(pos, pos + node.nodeSize);
  tr.setSelection(TextSelection.create(tr.doc, pos + primary.length));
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

  const tr = view.state.tr.setNodeAttribute(pos, attrName, value);
  if (
    view.state.selection instanceof NodeSelection &&
    view.state.selection.from === pos
  ) {
    tr.setSelection(NodeSelection.create(tr.doc, pos));
  }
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

export function deleteContainerOrFallbackToP(view: EditorView, pos: number) {
  const node = view.state.doc.nodeAt(pos);
  if (!node) return;

  if (canDeleteNodeAt(view, pos)) {
    deleteNodeAt(view, pos);
    return;
  }

  // If this container is the sole body child inside <div>, replace with an empty <p>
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
  blockName: "p" | "head" | "block_quote" | "l" | "item"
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
    const revertTarget =
      parentContainer.type.name === "lg"
        ? teiSchema.nodes.l
        : parentContainer.type.name === "list"
          ? teiSchema.nodes.item
          : teiSchema.nodes.p;
    return setBlockType(revertTarget)(view.state);
  }

  if (setBlockType(teiSchema.nodes.head)(view.state)) {
    return true;
  }

  const indexInParent = $from.index($from.depth - 1);
  return (
    indexInParent === 0 &&
    parentContainer.childCount === 1 &&
    (parentContainer.type.name === "div" ||
      parentContainer.type.name === "lg" ||
      parentContainer.type.name === "list")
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
      const revertTarget =
        parentContainer.type.name === "lg"
          ? "l"
          : parentContainer.type.name === "list"
            ? "item"
            : "p";
      setTeiBlockType(view, revertTarget);
      return;
    }

    if (setBlockType(teiSchema.nodes.head)(state, view.dispatch)) {
      view.focus();
      return;
    }

    const indexInParent = $from.index($from.depth - 1);
    if (
      indexInParent === 0 &&
      parentContainer.childCount === 1 &&
      (parentContainer.type.name === "div" ||
        parentContainer.type.name === "lg" ||
        parentContainer.type.name === "list")
    ) {
      const trailingNode =
        parentContainer.type.name === "lg"
          ? teiSchema.nodes.l.create()
          : parentContainer.type.name === "list"
            ? teiSchema.nodes.item.create()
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

export function canInsertDivBlock(
  view: EditorView,
  blockType: "lg" | "list" | "table" | "sp"
): boolean {
  const { $from } = view.state.selection;
  const nodeType = teiSchema.nodes[blockType];
  if (!nodeType) return false;

  for (let d = $from.depth; d >= 1; d--) {
    if ($from.node(d).type.name === "div" && d + 1 <= $from.depth) {
      const insertIndex = $from.index(d) + 1;
      return $from.node(d).canReplaceWith(insertIndex, insertIndex, nodeType);
    }
  }
  return false;
}

export function insertDivBlock(
  view: EditorView,
  blockType: "lg" | "list" | "table" | "sp"
) {
  const { $from } = view.state.selection;
  const nodeType = teiSchema.nodes[blockType];
  if (!nodeType) return;

  for (let d = $from.depth; d >= 1; d--) {
    if ($from.node(d).type.name === "div" && d + 1 <= $from.depth) {
      const insertIndex = $from.index(d) + 1;
      if (!$from.node(d).canReplaceWith(insertIndex, insertIndex, nodeType)) {
        return;
      }

      const insertPos = $from.after(d + 1);
      let newNode: Node;
      let cursorOffset = 2;

      if (blockType === "lg") {
        newNode = teiSchema.nodes.lg.create({ type: "stanza" }, [
          teiSchema.nodes.l.create(),
        ]);
      } else if (blockType === "list") {
        newNode = teiSchema.nodes.list.create({ type: "simple" }, [
          teiSchema.nodes.item.create(),
        ]);
      } else if (blockType === "table") {
        newNode = teiSchema.nodes.table.create(null, [
          teiSchema.nodes.row.create({ role: "label" }, [
            teiSchema.nodes.cell.create(),
            teiSchema.nodes.cell.create(),
          ]),
          teiSchema.nodes.row.create(null, [
            teiSchema.nodes.cell.create(),
            teiSchema.nodes.cell.create(),
          ]),
        ]);
        cursorOffset = 3; // inside table -> row -> cell
      } else {
        newNode = teiSchema.nodes.sp.create({ who: "" }, [
          teiSchema.nodes.speaker.create(),
          teiSchema.nodes.p.create(),
        ]);
      }

      const tr = view.state.tr.insert(insertPos, newNode);
      tr.setSelection(TextSelection.create(tr.doc, insertPos + cursorOffset));
      view.dispatch(tr.scrollIntoView());
      view.focus();
      return;
    }
  }
}

export function addTableRowAfter(
  view: EditorView,
  tableInfo: EnclosingTableInfo
) {
  const rowNode = view.state.doc.nodeAt(tableInfo.rowPos);
  if (!rowNode) return;

  const insertPos = tableInfo.rowPos + rowNode.nodeSize;
  const cells = Array.from({ length: Math.max(tableInfo.colCount, 1) }, () =>
    teiSchema.nodes.cell.create()
  );
  const newRow = teiSchema.nodes.row.create(null, cells);
  const tr = view.state.tr.insert(insertPos, newRow);
  tr.setSelection(TextSelection.create(tr.doc, insertPos + 2));
  view.dispatch(tr.scrollIntoView());
  view.focus();
}

export function deleteTableRow(
  view: EditorView,
  tableInfo: EnclosingTableInfo
) {
  if (tableInfo.rowCount <= 1) return;
  deleteNodeAt(view, tableInfo.rowPos);
}

export function addTableColAfter(
  view: EditorView,
  tableInfo: EnclosingTableInfo
) {
  const tableNode = view.state.doc.nodeAt(tableInfo.pos);
  if (!tableNode) return;

  const { tr } = view.state;
  const insertPositions: number[] = [];

  let rowOffset = tableInfo.pos + 1;
  tableNode.forEach((row) => {
    let cellOffset = rowOffset + 1;
    let targetPos = cellOffset;
    row.forEach((cell, _offset, idx) => {
      if (idx <= tableInfo.colIndex) {
        targetPos = cellOffset + cell.nodeSize;
      }
      cellOffset += cell.nodeSize;
    });
    insertPositions.push(targetPos);
    rowOffset += row.nodeSize;
  });

  // Insert in reverse document order so earlier positions stay valid
  for (let i = insertPositions.length - 1; i >= 0; i--) {
    tr.insert(insertPositions[i], teiSchema.nodes.cell.create());
  }

  view.dispatch(tr.scrollIntoView());
  view.focus();
}

export function deleteTableCol(
  view: EditorView,
  tableInfo: EnclosingTableInfo
) {
  if (tableInfo.colCount <= 1) return;
  const tableNode = view.state.doc.nodeAt(tableInfo.pos);
  if (!tableNode) return;

  const { tr } = view.state;
  const rangesToDelete: { from: number; to: number }[] = [];

  let rowOffset = tableInfo.pos + 1;
  tableNode.forEach((row) => {
    if (row.childCount <= 1) {
      rowOffset += row.nodeSize;
      return;
    }
    const targetCol = Math.min(tableInfo.colIndex, row.childCount - 1);
    let cellOffset = rowOffset + 1;
    row.forEach((cell, _offset, idx) => {
      if (idx === targetCol) {
        rangesToDelete.push({ from: cellOffset, to: cellOffset + cell.nodeSize });
      }
      cellOffset += cell.nodeSize;
    });
    rowOffset += row.nodeSize;
  });

  for (let i = rangesToDelete.length - 1; i >= 0; i--) {
    tr.delete(rangesToDelete[i].from, rangesToDelete[i].to);
  }

  view.dispatch(tr.scrollIntoView());
  view.focus();
}

export function toggleTableRowHeader(
  view: EditorView,
  tableInfo: EnclosingTableInfo
) {
  const nextRole = tableInfo.rowRole === "label" ? "" : "label";
  updateNodeAttr(view, tableInfo.rowPos, "role", nextRole);
}

export function insertNewDiv(view: EditorView) {
  const { $from } = view.state.selection;
  for (let d = $from.depth; d >= 1; d--) {
    if ($from.node(d).type.name === "div") {
      const insertPos = $from.after(d);
      const divNode = teiSchema.nodes.div.create({ type: "section" }, [
        teiSchema.nodes.head.create(),
        teiSchema.nodes.p.create(),
      ]);
      const tr = view.state.tr.insert(insertPos, divNode);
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
 * Counts how many tagged spans (and <sp @who> speeches) reference each "#xml-id".
 * Returns a map keyed by `${markName}:#${id}` -> count.
 */
export function countEntityRefsInDoc(doc: Node): Record<string, number> {
  const counts: Record<string, number> = {};
  const entityMarks = new Set(["persName", "placeName", "orgName"]);

  doc.descendants((node) => {
    if (node.type.name === "sp") {
      const who = typeof node.attrs.who === "string" ? node.attrs.who.trim() : "";
      if (who.startsWith("#")) {
        const key = `persName:${who}`;
        counts[key] = (counts[key] ?? 0) + 1;
      }
      return;
    }
    if (!node.isText) return;
    for (const mark of node.marks) {
      if (!entityMarks.has(mark.type.name)) continue;
      const ref =
        typeof mark.attrs.ref === "string" ? mark.attrs.ref.trim() : "";
      if (!ref.startsWith("#")) continue;
      const key = `${mark.type.name}:${ref}`;
      counts[key] = (counts[key] ?? 0) + 1;
    }
  });

  return counts;
}

/**
 * Updates all references to `#oldId` -> `#newId` across inline marks and `<sp @who>`.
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
    if (markName === "persName" && node.type.name === "sp" && node.attrs.who === oldRef) {
      tr.setNodeMarkup(pos, undefined, { ...node.attrs, who: newRef });
      updatedCount++;
      return;
    }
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
