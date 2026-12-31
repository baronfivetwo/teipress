import { Plugin, PluginKey } from "prosemirror-state";
import { Decoration, DecorationSet } from "prosemirror-view";
import type { ValidationIssue } from "./useTeiValidation";

export const validationPluginKey = new PluginKey<DecorationSet>("teiValidation");

export function createValidationPlugin() {
  return new Plugin<DecorationSet>({
    key: validationPluginKey,
    state: {
      init() {
        return DecorationSet.empty;
      },
      apply(tr, oldSet, _oldState, newState) {
        const issues = tr.getMeta(validationPluginKey) as ValidationIssue[] | undefined;

        // If new validation issues arrived from React, rebuild decorations
        if (issues !== undefined) {
          if (issues.length === 0) return DecorationSet.empty;

          const decorations: Decoration[] = [];
          const badTags = new Set(
            issues.map((i) => i.elementName).filter((name): name is string => Boolean(name))
          );

          newState.doc.descendants((node, pos) => {
            const teiTagName =
              node.type.name === "tei_text"
                ? "text"
                : node.type.name === "block_quote"
                  ? "quote"
                  : node.type.name;
            // Highlight matching block/inline nodes (e.g., "div", "p", "head", "quote")
            if (badTags.has(teiTagName)) {
              decorations.push(
                Decoration.node(pos, pos + node.nodeSize, {
                  class: "tei-invalid-node",
                })
              );
            }
            // Highlight matching marks (e.g., "persName")
            if (node.isText && node.marks.some((m) => badTags.has(m.type.name))) {
              decorations.push(
                Decoration.inline(pos, pos + node.nodeSize, {
                  class: "tei-invalid-node",
                })
              );
            }
          });

          // Fallback: if Jing reported a document-level error without a specific tag name,
          // underline the active block around the cursor
          if (decorations.length === 0 && issues.length > 0) {
            const { $from } = newState.selection;
            if ($from.depth >= 1) {
              decorations.push(
                Decoration.node($from.before($from.depth), $from.after($from.depth), {
                  class: "tei-invalid-node",
                })
              );
            }
          }

          return DecorationSet.create(newState.doc, decorations);
        }

        // Otherwise map existing highlights cleanly as the user types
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
