import { NodeSelection, type EditorState } from "prosemirror-state";
import type { Mark, MarkType, ResolvedPos } from "prosemirror-model";
import { teiSchema } from "./TeiSchema";
import { TEI_MARK_TAGS } from "./teiTagRegistry";

export interface BreadcrumbItem {
  name: string;
  pos: number | null;
  kind: "block" | "mark" | "milestone";
  summary?: string;
}

export interface ActiveMarkInfo {
  name: string;
  attrs: Record<string, string>;
  from: number;
  to: number;
  text: string;
}

export interface ActiveNodeInfo {
  name: string;
  pos: number;
  attrs: Record<string, string>;
}

export interface EnclosingTableInfo {
  pos: number;
  rowPos: number;
  rowIndex: number;
  rowCount: number;
  rowRole: string;
  colIndex: number;
  colCount: number;
}

export interface SelectionSnapshot {
  path: BreadcrumbItem[];
  from: number;
  to: number;
  hasSelection: boolean;
  activeMarks: Record<string, ActiveMarkInfo>;
  allowedMarks: string[];
  canInsertInlineNode: boolean;
  selectedMilestone: ActiveNodeInfo | null;
  selectedChoice: ActiveNodeInfo | null;
  activeBlock: ActiveNodeInfo | null;
  enclosingDiv: ActiveNodeInfo | null;
  enclosingLg: ActiveNodeInfo | null;
  enclosingList: ActiveNodeInfo | null;
  enclosingTable: EnclosingTableInfo | null;
  enclosingSp: ActiveNodeInfo | null;
}

function normalizeAttrs(attrs: Record<string, unknown>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(attrs)) {
    out[k] = v === null || v === undefined ? "" : String(v);
  }
  return out;
}

function findContiguousMarkRange(
  $pos: ResolvedPos,
  mark: Mark
): { from: number; to: number } | null {
  const parent = $pos.parent;
  const parentStart = $pos.start();
  const childCount = parent.childCount;
  if (childCount === 0) return null;

  let startIndex = -1;
  let offset = 0;
  for (let i = 0; i < childCount; i++) {
    const child = parent.child(i);
    const childEnd = offset + child.nodeSize;
    if (
      $pos.parentOffset >= offset &&
      $pos.parentOffset <= childEnd &&
      mark.isInSet(child.marks)
    ) {
      startIndex = i;
      break;
    }
    offset = childEnd;
  }

  if (startIndex === -1) return null;

  let firstIndex = startIndex;
  while (firstIndex > 0 && mark.isInSet(parent.child(firstIndex - 1).marks)) {
    firstIndex--;
  }

  let lastIndex = startIndex;
  while (
    lastIndex < childCount - 1 &&
    mark.isInSet(parent.child(lastIndex + 1).marks)
  ) {
    lastIndex++;
  }

  let fromOffset = 0;
  for (let i = 0; i < firstIndex; i++) {
    fromOffset += parent.child(i).nodeSize;
  }

  let toOffset = fromOffset;
  for (let i = firstIndex; i <= lastIndex; i++) {
    toOffset += parent.child(i).nodeSize;
  }

  return {
    from: parentStart + fromOffset,
    to: parentStart + toOffset,
  };
}

function getActiveMarkInfo(
  state: EditorState,
  markType: MarkType
): ActiveMarkInfo | null {
  const { from, to, empty, $from } = state.selection;

  if (empty) {
    const marks = state.storedMarks || $from.marks();
    const mark = markType.isInSet(marks);
    if (!mark) return null;

    const range = findContiguousMarkRange($from, mark) ?? { from, to };
    return {
      name: markType.name,
      attrs: normalizeAttrs(mark.attrs),
      from: range.from,
      to: range.to,
      text:
        range.from < range.to
          ? state.doc.textBetween(range.from, range.to, " ").trim()
          : "",
    };
  }

  if (!state.doc.rangeHasMark(from, to, markType)) {
    return null;
  }

  let foundMark: Mark | null = null;
  state.doc.nodesBetween(from, to, (node) => {
    if (foundMark) return false;
    const mark = markType.isInSet(node.marks);
    if (mark) {
      foundMark = mark;
      return false;
    }
  });

  if (!foundMark) return null;

  return {
    name: markType.name,
    attrs: normalizeAttrs((foundMark as Mark).attrs),
    from,
    to,
    text: from < to ? state.doc.textBetween(from, to, " ").trim() : "",
  };
}

export function getSelectionSnapshot(state: EditorState): SelectionSnapshot {
  const { selection } = state;
  const { from, to, empty, $from } = selection;

  const path: BreadcrumbItem[] = [];
  let activeBlock: ActiveNodeInfo | null = null;
  let enclosingDiv: ActiveNodeInfo | null = null;
  let enclosingLg: ActiveNodeInfo | null = null;
  let enclosingList: ActiveNodeInfo | null = null;
  let enclosingSp: ActiveNodeInfo | null = null;

  let tableDepth = -1;
  let rowDepth = -1;

  for (let depth = 1; depth <= $from.depth; depth++) {
    const node = $from.node(depth);
    const pos = $from.before(depth);
    const tagName =
      node.type.name === "tei_text"
        ? "text"
        : node.type.name === "block_quote"
          ? "quote"
          : node.type.name;
    const attrs = normalizeAttrs(node.attrs);

    const summary = attrs.type
      ? `@type="${attrs.type}"`
      : attrs.who
        ? `@who="${attrs.who}"`
        : attrs.role
          ? `@role="${attrs.role}"`
          : undefined;
    path.push({ name: tagName, pos, kind: "block", summary });

    if (node.isTextblock) {
      activeBlock = { name: tagName, pos, attrs };
    }
    if (node.type.name === "div") {
      enclosingDiv = { name: "div", pos, attrs };
    }
    if (node.type.name === "lg") {
      enclosingLg = { name: "lg", pos, attrs };
    }
    if (node.type.name === "list") {
      enclosingList = { name: "list", pos, attrs };
    }
    if (node.type.name === "sp") {
      enclosingSp = { name: "sp", pos, attrs };
    }
    if (node.type.name === "table") {
      tableDepth = depth;
    }
    if (node.type.name === "row") {
      rowDepth = depth;
    }
  }

  let enclosingTable: EnclosingTableInfo | null = null;
  if (tableDepth !== -1 && rowDepth !== -1) {
    const tableNode = $from.node(tableDepth);
    const rowNode = $from.node(rowDepth);
    enclosingTable = {
      pos: $from.before(tableDepth),
      rowPos: $from.before(rowDepth),
      rowIndex: $from.index(tableDepth),
      rowCount: tableNode.childCount,
      rowRole: String(rowNode.attrs.role ?? ""),
      colIndex: $from.index(rowDepth),
      colCount: rowNode.childCount,
    };
  }

  let selectedMilestone: ActiveNodeInfo | null = null;
  let selectedChoice: ActiveNodeInfo | null = null;

  if (selection instanceof NodeSelection) {
    const node = selection.node;
    if (
      node.type.name === "lb" ||
      node.type.name === "pb" ||
      node.type.name === "gap"
    ) {
      const attrs = normalizeAttrs(node.attrs);
      selectedMilestone = { name: node.type.name, pos: selection.from, attrs };
      const summary = attrs.n
        ? `@n="${attrs.n}"`
        : attrs.reason
          ? `@reason="${attrs.reason}"`
          : undefined;
      path.push({
        name: node.type.name,
        pos: selection.from,
        kind: "milestone",
        summary,
      });
    } else if (node.type.name === "choice") {
      const attrs = normalizeAttrs(node.attrs);
      selectedChoice = { name: "choice", pos: selection.from, attrs };
      path.push({
        name: "choice",
        pos: selection.from,
        kind: "milestone",
        summary: attrs.variant || undefined,
      });
    }
  }

  const activeMarks: Record<string, ActiveMarkInfo> = {};
  const allowedMarks: string[] = [];

  for (const tag of TEI_MARK_TAGS) {
    const markType = teiSchema.marks[tag.name];
    if (!markType) continue;

    if ($from.parent.type.allowsMarkType(markType)) {
      allowedMarks.push(tag.name);
    }

    const info = getActiveMarkInfo(state, markType);
    if (info) {
      activeMarks[tag.name] = info;
      const firstAttr = Object.entries(info.attrs).find(([, v]) => v);
      path.push({
        name: tag.name,
        pos: info.from,
        kind: "mark",
        summary: firstAttr ? `@${firstAttr[0]}="${firstAttr[1]}"` : undefined,
      });
    }
  }

  const canInsertInlineNode =
    $from.parent.isTextblock &&
    $from.parent.canReplaceWith(
      $from.index(),
      $from.index(),
      teiSchema.nodes.lb
    );

  return {
    path,
    from,
    to,
    hasSelection: !empty,
    activeMarks,
    allowedMarks,
    canInsertInlineNode,
    selectedMilestone,
    selectedChoice,
    activeBlock,
    enclosingDiv,
    enclosingLg,
    enclosingList,
    enclosingTable,
    enclosingSp,
  };
}
