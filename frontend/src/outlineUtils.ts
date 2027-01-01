import type { Node } from "prosemirror-model";

export interface OutlineItem {
  pos: number;
  endPos: number;
  depth: number;
  divType: string;
  title: string;
  hasHead: boolean;
}

export function extractDocumentOutline(doc: Node): OutlineItem[] {
  const items: OutlineItem[] = [];

  function walk(node: Node, pos: number, divDepth: number) {
    let childPos = pos + 1;
    node.forEach((child) => {
      if (child.type.name === "div") {
        const divType =
          typeof child.attrs.type === "string" ? child.attrs.type.trim() : "";
        let title = "";
        let hasHead = false;
        if (child.firstChild?.type.name === "head") {
          hasHead = true;
          title = child.firstChild.textContent.trim();
        }
        items.push({
          pos: childPos,
          endPos: childPos + child.nodeSize,
          depth: divDepth,
          divType,
          title: title || (divType ? `Untitled ${divType}` : "Untitled section"),
          hasHead,
        });
        walk(child, childPos, divDepth + 1);
      } else if (!child.isTextblock && !child.isLeaf) {
        walk(child, childPos, divDepth);
      }
      childPos += child.nodeSize;
    });
  }

  walk(doc, -1, 0);
  return items;
}
