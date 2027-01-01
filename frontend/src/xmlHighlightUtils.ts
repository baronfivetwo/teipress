import type { SerializedTeiResult } from "./TeiSchema";

export interface XmlToken {
  type: "punct" | "tag" | "attr" | "value" | "comment" | "pi" | "text";
  text: string;
}

export interface XmlColRange {
  startCol: number;
  endCol: number;
}

export interface XmlSelectionSync {
  activeLine: number | null;
  rangesByLine: Record<number, XmlColRange>;
}

function escapeXmlForOffset(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function mergeRange(
  map: Record<number, XmlColRange>,
  line: number,
  startCol: number,
  endCol: number
) {
  if (endCol <= startCol) return;
  const existing = map[line];
  if (!existing) {
    map[line] = { startCol, endCol };
  } else {
    existing.startCol = Math.min(existing.startCol, startCol);
    existing.endCol = Math.max(existing.endCol, endCol);
  }
}

/**
 * Maps the current ProseMirror selection [from, to] to exact 1-based line and
 * half-open column ranges [startCol, endCol) in the serialized TEI XML pane.
 */
export function computeXmlSelectionSync(
  serialized: SerializedTeiResult,
  from: number,
  to: number
): XmlSelectionSync {
  const rangesByLine: Record<number, XmlColRange> = {};

  if (from < to) {
    for (const seg of serialized.textSegments) {
      const overlapFrom = Math.max(from, seg.from);
      const overlapTo = Math.min(to, seg.to);
      if (overlapFrom < overlapTo) {
        const prefixLen = escapeXmlForOffset(
          seg.rawText.slice(0, overlapFrom - seg.from)
        ).length;
        const selectedLen = escapeXmlForOffset(
          seg.rawText.slice(overlapFrom - seg.from, overlapTo - seg.from)
        ).length;
        mergeRange(
          rangesByLine,
          seg.line,
          seg.col + prefixLen,
          seg.col + prefixLen + selectedLen
        );
      }
    }

    for (const loc of serialized.locations) {
      if (loc.kind === "inline-node" && loc.from < to && loc.to > from) {
        mergeRange(rangesByLine, loc.line, loc.col, loc.endCol);
      } else if (loc.kind === "mark" && from <= loc.from && to >= loc.to) {
        mergeRange(rangesByLine, loc.line, loc.col, loc.endCol);
      }
    }

    const lines = Object.keys(rangesByLine)
      .map(Number)
      .sort((a, b) => a - b);
    if (lines.length > 0) {
      return { activeLine: lines[0], rangesByLine };
    }
  }

  // Collapsed cursor (or empty block selection): highlight the enclosing XML line
  let bestLine: number | null = null;
  let bestSpan = Number.POSITIVE_INFINITY;
  for (const loc of serialized.locations) {
    if (loc.kind === "block" && loc.from <= from && from <= loc.to) {
      const span = loc.to - loc.from;
      const singleLineBonus = loc.line === loc.endLine ? 0 : 100000;
      const score = span + singleLineBonus;
      if (score < bestSpan) {
        bestSpan = score;
        bestLine = loc.line;
      }
    }
  }

  return { activeLine: bestLine, rangesByLine };
}

export function tokenizeXmlLine(line: string): XmlToken[] {
  const tokens: XmlToken[] = [];
  let i = 0;
  const len = line.length;

  while (i < len) {
    if (line.startsWith("<!--", i)) {
      const end = line.indexOf("-->", i + 4);
      const stop = end === -1 ? len : end + 3;
      tokens.push({ type: "comment", text: line.slice(i, stop) });
      i = stop;
      continue;
    }

    if (line.startsWith("<?", i)) {
      const end = line.indexOf("?>", i + 2);
      const stop = end === -1 ? len : end + 2;
      tokens.push({ type: "pi", text: line.slice(i, stop) });
      i = stop;
      continue;
    }

    if (line[i] === "<") {
      const isClosing = line[i + 1] === "/";
      tokens.push({ type: "punct", text: isClosing ? "</" : "<" });
      i += isClosing ? 2 : 1;

      const tagStart = i;
      while (i < len && !/[\s/>]/.test(line[i])) i++;
      if (i > tagStart) {
        tokens.push({ type: "tag", text: line.slice(tagStart, i) });
      }

      while (i < len) {
        const wsStart = i;
        while (i < len && /\s/.test(line[i])) i++;
        if (i > wsStart) {
          tokens.push({ type: "text", text: line.slice(wsStart, i) });
        }
        if (i >= len) break;

        if (line.startsWith("/>", i)) {
          tokens.push({ type: "punct", text: "/>" });
          i += 2;
          break;
        }
        if (line[i] === ">") {
          tokens.push({ type: "punct", text: ">" });
          i += 1;
          break;
        }

        const attrStart = i;
        while (i < len && !/[\s=/>]/.test(line[i])) i++;
        if (i > attrStart) {
          tokens.push({ type: "attr", text: line.slice(attrStart, i) });
        }

        if (line[i] === "=") {
          tokens.push({ type: "punct", text: "=" });
          i++;
        }

        if (line[i] === '"' || line[i] === "'") {
          const quote = line[i];
          const valStart = i;
          i++;
          while (i < len && line[i] !== quote) i++;
          if (i < len) i++;
          tokens.push({ type: "value", text: line.slice(valStart, i) });
        } else if (i === attrStart) {
          tokens.push({ type: "text", text: line[i] });
          i++;
        }
      }
      continue;
    }

    const nextLt = line.indexOf("<", i);
    const stop = nextLt === -1 ? len : nextLt;
    tokens.push({ type: "text", text: line.slice(i, stop) });
    i = stop;
  }

  return tokens;
}
