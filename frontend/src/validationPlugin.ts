import { Plugin, PluginKey } from "prosemirror-state";
import { Decoration, DecorationSet } from "prosemirror-view";
import type { XmlSourceLocation } from "./TeiSchema";
import type { ValidationIssue } from "./useTeiValidation";

export interface ValidationPluginPayload {
  issues: ValidationIssue[];
  locations: XmlSourceLocation[];
  headerStartLine: number;
  headerEndLine: number;
}

export type ResolvedIssueTarget =
  | { area: "manuscript"; location: XmlSourceLocation }
  | { area: "entities"; line: number }
  | { area: "header"; line: number }
  | null;

export const validationPluginKey = new PluginKey<DecorationSet>("teiValidation");

function colDistance(loc: XmlSourceLocation, column: number): number {
  if (column <= 0) return 0;
  if (column >= loc.col && column <= loc.endCol) return 0;
  return Math.min(Math.abs(column - loc.col), Math.abs(column - loc.endCol));
}

function pickBestCandidate(
  candidates: XmlSourceLocation[],
  column: number
): XmlSourceLocation | null {
  if (candidates.length === 0) return null;
  return candidates.reduce((best, cur) => {
    const bestDist = colDistance(best, column);
    const curDist = colDistance(cur, column);
    if (curDist !== bestDist) return curDist < bestDist ? cur : best;
    const bestSpan = best.to - best.from;
    const curSpan = cur.to - cur.from;
    return curSpan < bestSpan ? cur : best;
  });
}

/**
 * Maps a Jing validation issue (line, column, optional elementName) to either
 * an exact ProseMirror node/mark range or the <teiHeader> / Entities tab.
 */
export function resolveValidationIssueTarget(
  issue: ValidationIssue,
  locations: XmlSourceLocation[],
  headerStartLine: number,
  headerEndLine: number
): ResolvedIssueTarget {
  if (issue.line >= headerStartLine && issue.line <= headerEndLine) {
    const msg = issue.message.toLowerCase();
    const isAuthority =
      msg.includes("particdesc") ||
      msg.includes("settingdesc") ||
      msg.includes("listperson") ||
      msg.includes("listplace") ||
      msg.includes("listorg") ||
      msg.includes('"person"') ||
      msg.includes('"place"') ||
      msg.includes('"org"');
    return {
      area: isAuthority ? "entities" : "header",
      line: issue.line,
    };
  }

  const exactLine = locations.filter((loc) => loc.line === issue.line);

  // 1. Exact line + exact tagName
  if (issue.elementName) {
    const exactMatch = pickBestCandidate(
      exactLine.filter((loc) => loc.tagName === issue.elementName),
      issue.column
    );
    if (exactMatch) return { area: "manuscript", location: exactMatch };

    // 2. Closing line + exact tagName (e.g., incomplete <div> or <body>)
    const closingMatch = pickBestCandidate(
      locations.filter(
        (loc) =>
          loc.endLine === issue.line && loc.tagName === issue.elementName
      ),
      issue.column
    );
    if (closingMatch) return { area: "manuscript", location: closingMatch };
  }

  // 3. Inline mark or inline node on exact line matching column (e.g., child of <choice>)
  const inlineOnLine = pickBestCandidate(
    exactLine.filter((loc) => loc.kind !== "block"),
    issue.column
  );
  if (inlineOnLine && colDistance(inlineOnLine, issue.column) <= 2) {
    return { area: "manuscript", location: inlineOnLine };
  }

  // 4. Narrowest block on exact line (or closing line)
  const blockOnLine = pickBestCandidate(
    locations.filter(
      (loc) => loc.line === issue.line || loc.endLine === issue.line
    ),
    issue.column
  );
  if (blockOnLine) return { area: "manuscript", location: blockOnLine };

  // 5. Narrowest enclosing block spanning issue.line
  const spanning = pickBestCandidate(
    locations.filter(
      (loc) => loc.line <= issue.line && loc.endLine >= issue.line
    ),
    issue.column
  );
  if (spanning) return { area: "manuscript", location: spanning };

  return null;
}

export function createValidationPlugin() {
  return new Plugin<DecorationSet>({
    key: validationPluginKey,
    state: {
      init() {
        return DecorationSet.empty;
      },
      apply(tr, oldSet, _oldState, newState) {
        const payload = tr.getMeta(validationPluginKey) as
          | ValidationPluginPayload
          | undefined;

        if (payload !== undefined) {
          const { issues, locations, headerStartLine, headerEndLine } = payload;
          if (issues.length === 0) return DecorationSet.empty;

          const decorations: Decoration[] = [];
          const seenRanges = new Set<string>();
          const docSize = newState.doc.content.size;

          let hasManuscriptIssue = false;

          for (const issue of issues) {
            const target = resolveValidationIssueTarget(
              issue,
              locations,
              headerStartLine,
              headerEndLine
            );
            if (!target || target.area !== "manuscript") continue;

            hasManuscriptIssue = true;
            const loc = target.location;
            if (loc.from < 0 || loc.to > docSize || loc.from >= loc.to) {
              continue;
            }

            const key = `${loc.kind}:${loc.from}:${loc.to}`;
            if (seenRanges.has(key)) continue;
            seenRanges.add(key);

            if (loc.kind === "mark") {
              decorations.push(
                Decoration.inline(loc.from, loc.to, {
                  class: "tei-invalid-node",
                  title: `Line ${issue.line}:${issue.column} — ${issue.message}`,
                })
              );
            } else {
              decorations.push(
                Decoration.node(loc.from, loc.to, {
                  class: "tei-invalid-node",
                  title: `Line ${issue.line}:${issue.column} — ${issue.message}`,
                })
              );
            }
          }

          // Fallback: if issues were in the manuscript (not header) and none mapped by line,
          // highlight the active block around the cursor
          if (
            decorations.length === 0 &&
            !hasManuscriptIssue &&
            issues.some(
              (i) => i.line < headerStartLine || i.line > headerEndLine
            )
          ) {
            const { $from } = newState.selection;
            if ($from.depth >= 1) {
              decorations.push(
                Decoration.node(
                  $from.before($from.depth),
                  $from.after($from.depth),
                  { class: "tei-invalid-node" }
                )
              );
            }
          }

          return DecorationSet.create(newState.doc, decorations);
        }

        // Map existing highlights cleanly as the user types
        return oldSet.map(tr.mapping, tr.doc);
      },
    },
    props: {
      decorations(state) {
        return validationPluginKey.getState(state);
      },
    },
  });
}
