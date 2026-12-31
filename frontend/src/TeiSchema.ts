import { DOMParser, Schema, type Mark, type Node } from "prosemirror-model";
import { DEFAULT_TEI_HEADER_XML, indentXmlBlock } from "./teiHeaderUtils";

const TEI_NS = "http://www.tei-c.org/ns/1.0";
const XML_NS = "http://www.w3.org/XML/1998/namespace";

function readAttr(dom: HTMLElement | string, attrName: string, dataAttrName?: string): string {
  if (typeof dom === "string") return "";
  if (attrName === "xml:lang") {
    return (
      dom.getAttributeNS?.(XML_NS, "lang") ||
      dom.getAttribute("xml:lang") ||
      dom.getAttribute("data-xml-lang") ||
      ""
    );
  }
  return dom.getAttribute(attrName) || (dataAttrName ? dom.getAttribute(dataAttrName) : null) || "";
}

function toDataAttrs(tagName: string, attrs: Record<string, unknown>): Record<string, string> {
  const out: Record<string, string> = { "data-tei-tag": tagName };
  for (const [key, val] of Object.entries(attrs)) {
    if (val !== null && val !== undefined && val !== "") {
      const dataKey = `data-${key.replace(/:/g, "-")}`;
      out[dataKey] = String(val);
    }
  }
  return out;
}

export const teiSchema = new Schema({
  nodes: {
    doc: {
      content: "tei_text",
    },
    text: {
      group: "inline",
    },
    tei_text: {
      content: "body",
      parseDOM: [
        { tag: "div[data-tei-tag='text']" },
        { tag: "text" },
      ],
      toDOM() {
        return ["div", { "data-tei-tag": "text" }, 0];
      },
    },
    body: {
      content: "div+",
      parseDOM: [
        { tag: "div[data-tei-tag='body']" },
        { tag: "body" },
      ],
      toDOM() {
        return ["div", { "data-tei-tag": "body" }, 0];
      },
    },
    div: {
      content: "head? ((p | block_quote | lg)+ div* | div+)",
      attrs: {
        type: { default: "" },
      },
      parseDOM: [
        {
          tag: "section[data-tei-tag='div']",
          getAttrs: (dom) => ({ type: readAttr(dom as HTMLElement, "data-type") }),
        },
        {
          tag: "div",
          getAttrs: (dom) => ({ type: readAttr(dom as HTMLElement, "type", "data-type") }),
        },
      ],
      toDOM(node) {
        return ["section", toDataAttrs("div", node.attrs), 0];
      },
    },
    head: {
      content: "inline*",
      parseDOM: [
        { tag: "h2[data-tei-tag='head']" },
        { tag: "head" },
      ],
      toDOM() {
        return ["h2", { "data-tei-tag": "head" }, 0];
      },
    },
    p: {
      content: "inline*",
      parseDOM: [
        { tag: "p[data-tei-tag='p']" },
        { tag: "p" },
      ],
      toDOM() {
        return ["p", { "data-tei-tag": "p" }, 0];
      },
    },
    block_quote: {
      content: "inline*",
      attrs: {
        source: { default: "" },
        type: { default: "" },
      },
      parseDOM: [
        {
          tag: "blockquote[data-tei-tag='quote']",
          getAttrs: (dom) => ({
            source: readAttr(dom as HTMLElement, "data-source"),
            type: readAttr(dom as HTMLElement, "data-type"),
          }),
        },
        {
          tag: "quote",
          context: "div/",
          getAttrs: (dom) => ({
            source: readAttr(dom as HTMLElement, "source", "data-source"),
            type: readAttr(dom as HTMLElement, "type", "data-type"),
          }),
        },
      ],
      toDOM(node) {
        return ["blockquote", toDataAttrs("quote", node.attrs), 0];
      },
    },
    lg: {
      content: "head? l+",
      attrs: {
        type: { default: "" },
      },
      parseDOM: [
        {
          tag: "div[data-tei-tag='lg']",
          getAttrs: (dom) => ({ type: readAttr(dom as HTMLElement, "data-type") }),
        },
        {
          tag: "lg",
          getAttrs: (dom) => ({ type: readAttr(dom as HTMLElement, "type", "data-type") }),
        },
      ],
      toDOM(node) {
        return ["div", toDataAttrs("lg", node.attrs), 0];
      },
    },
    l: {
      content: "inline*",
      parseDOM: [
        { tag: "div[data-tei-tag='l']" },
        { tag: "l" },
      ],
      toDOM() {
        return ["div", { "data-tei-tag": "l" }, 0];
      },
    },
    lb: {
      inline: true,
      group: "inline",
      atom: true,
      attrs: {
        n: { default: "" },
      },
      parseDOM: [
        {
          tag: "span[data-tei-tag='lb']",
          getAttrs: (dom) => ({ n: readAttr(dom as HTMLElement, "data-n") }),
        },
        {
          tag: "lb",
          getAttrs: (dom) => ({ n: readAttr(dom as HTMLElement, "n", "data-n") }),
        },
      ],
      toDOM(node) {
        return [
          "span",
          {
            ...toDataAttrs("lb", node.attrs),
            class: "tei-milestone tei-milestone-lb",
            contenteditable: "false",
          },
          node.attrs.n ? `↵${node.attrs.n}` : "↵",
        ];
      },
    },
    pb: {
      inline: true,
      group: "inline",
      atom: true,
      attrs: {
        n: { default: "" },
        facs: { default: "" },
      },
      parseDOM: [
        {
          tag: "span[data-tei-tag='pb']",
          getAttrs: (dom) => ({
            n: readAttr(dom as HTMLElement, "data-n"),
            facs: readAttr(dom as HTMLElement, "data-facs"),
          }),
        },
        {
          tag: "pb",
          getAttrs: (dom) => ({
            n: readAttr(dom as HTMLElement, "n", "data-n"),
            facs: readAttr(dom as HTMLElement, "facs", "data-facs"),
          }),
        },
      ],
      toDOM(node) {
        const label = node.attrs.n ? `pb ${node.attrs.n}` : "pb";
        return [
          "span",
          {
            ...toDataAttrs("pb", node.attrs),
            class: "tei-milestone tei-milestone-pb",
            contenteditable: "false",
          },
          label,
        ];
      },
    },
  },
  marks: {
    persName: {
      attrs: {
        ref: { default: "" },
      },
      parseDOM: [
        {
          tag: "span[data-tei-tag='persName']",
          getAttrs: (dom) => ({ ref: readAttr(dom as HTMLElement, "data-ref") }),
        },
        {
          tag: "persName",
          getAttrs: (dom) => ({ ref: readAttr(dom as HTMLElement, "ref", "data-ref") }),
        },
      ],
      toDOM(mark) {
        return ["span", toDataAttrs("persName", mark.attrs), 0];
      },
    },
    placeName: {
      attrs: {
        ref: { default: "" },
      },
      parseDOM: [
        {
          tag: "span[data-tei-tag='placeName']",
          getAttrs: (dom) => ({ ref: readAttr(dom as HTMLElement, "data-ref") }),
        },
        {
          tag: "placeName",
          getAttrs: (dom) => ({ ref: readAttr(dom as HTMLElement, "ref", "data-ref") }),
        },
      ],
      toDOM(mark) {
        return ["span", toDataAttrs("placeName", mark.attrs), 0];
      },
    },
    orgName: {
      attrs: {
        ref: { default: "" },
      },
      parseDOM: [
        {
          tag: "span[data-tei-tag='orgName']",
          getAttrs: (dom) => ({ ref: readAttr(dom as HTMLElement, "data-ref") }),
        },
        {
          tag: "orgName",
          getAttrs: (dom) => ({ ref: readAttr(dom as HTMLElement, "ref", "data-ref") }),
        },
      ],
      toDOM(mark) {
        return ["span", toDataAttrs("orgName", mark.attrs), 0];
      },
    },
    date: {
      attrs: {
        when: { default: "" },
      },
      parseDOM: [
        {
          tag: "span[data-tei-tag='date']",
          getAttrs: (dom) => ({ when: readAttr(dom as HTMLElement, "data-when") }),
        },
        {
          tag: "date",
          getAttrs: (dom) => ({ when: readAttr(dom as HTMLElement, "when", "data-when") }),
        },
      ],
      toDOM(mark) {
        return ["span", toDataAttrs("date", mark.attrs), 0];
      },
    },
    hi: {
      attrs: {
        rend: { default: "italic" },
      },
      parseDOM: [
        {
          tag: "span[data-tei-tag='hi']",
          getAttrs: (dom) => ({ rend: readAttr(dom as HTMLElement, "data-rend") || "italic" }),
        },
        {
          tag: "hi",
          getAttrs: (dom) => ({ rend: readAttr(dom as HTMLElement, "rend", "data-rend") || "italic" }),
        },
      ],
      toDOM(mark) {
        return ["span", toDataAttrs("hi", mark.attrs), 0];
      },
    },
    emph: {
      parseDOM: [
        { tag: "span[data-tei-tag='emph']" },
        { tag: "emph" },
      ],
      toDOM() {
        return ["span", { "data-tei-tag": "emph" }, 0];
      },
    },
    foreign: {
      attrs: {
        "xml:lang": { default: "" },
      },
      parseDOM: [
        {
          tag: "span[data-tei-tag='foreign']",
          getAttrs: (dom) => ({ "xml:lang": readAttr(dom as HTMLElement, "xml:lang") }),
        },
        {
          tag: "foreign",
          getAttrs: (dom) => ({ "xml:lang": readAttr(dom as HTMLElement, "xml:lang") }),
        },
      ],
      toDOM(mark) {
        return ["span", toDataAttrs("foreign", mark.attrs), 0];
      },
    },
    term: {
      attrs: {
        ref: { default: "" },
        type: { default: "" },
      },
      parseDOM: [
        {
          tag: "span[data-tei-tag='term']",
          getAttrs: (dom) => ({
            ref: readAttr(dom as HTMLElement, "data-ref"),
            type: readAttr(dom as HTMLElement, "data-type"),
          }),
        },
        {
          tag: "term",
          getAttrs: (dom) => ({
            ref: readAttr(dom as HTMLElement, "ref", "data-ref"),
            type: readAttr(dom as HTMLElement, "type", "data-type"),
          }),
        },
      ],
      toDOM(mark) {
        return ["span", toDataAttrs("term", mark.attrs), 0];
      },
    },
    note: {
      attrs: {
        place: { default: "foot" },
        type: { default: "" },
      },
      parseDOM: [
        {
          tag: "span[data-tei-tag='note']",
          getAttrs: (dom) => ({
            place: readAttr(dom as HTMLElement, "data-place") || "foot",
            type: readAttr(dom as HTMLElement, "data-type"),
          }),
        },
        {
          tag: "note",
          getAttrs: (dom) => ({
            place: readAttr(dom as HTMLElement, "place", "data-place") || "foot",
            type: readAttr(dom as HTMLElement, "type", "data-type"),
          }),
        },
      ],
      toDOM(mark) {
        return ["span", toDataAttrs("note", mark.attrs), 0];
      },
    },
    quote: {
      attrs: {
        source: { default: "" },
        type: { default: "" },
      },
      parseDOM: [
        {
          tag: "span[data-tei-tag='quote']",
          getAttrs: (dom) => ({
            source: readAttr(dom as HTMLElement, "data-source"),
            type: readAttr(dom as HTMLElement, "data-type"),
          }),
        },
        {
          tag: "quote",
          getAttrs: (dom) => ({
            source: readAttr(dom as HTMLElement, "source", "data-source"),
            type: readAttr(dom as HTMLElement, "type", "data-type"),
          }),
        },
      ],
      toDOM(mark) {
        return ["span", toDataAttrs("quote", mark.attrs), 0];
      },
    },
  },
});

export const INITIAL_TEI_XML = `<TEI xmlns="http://www.tei-c.org/ns/1.0">\n${indentXmlBlock(DEFAULT_TEI_HEADER_XML, 1)}\n  <text>\n    <body>\n      <div>\n        <p></p>\n      </div>\n    </body>\n  </text>\n</TEI>`;

export function parseTeiXml(xmlString: string): Node {
  const parser = DOMParser.fromSchema(teiSchema);
  const xmlDoc = new globalThis.DOMParser().parseFromString(xmlString, "application/xml");

  const parseError = xmlDoc.querySelector("parsererror");
  if (parseError) {
    throw new Error(`Invalid XML: ${parseError.textContent ?? "parse error"}`);
  }

  const root = xmlDoc.documentElement;
  const textEl =
    root?.localName === "text"
      ? root
      : xmlDoc.getElementsByTagNameNS(TEI_NS, "text")[0] ??
        xmlDoc.getElementsByTagName("text")[0];

  if (!textEl) {
    throw new Error("Expected a <text> element.");
  }

  const fragment = parser.parseSlice(textEl);
  return teiSchema.nodes.doc.createAndFill({}, [
    teiSchema.nodes.tei_text.create({}, fragment.content),
  ])!;
}

export function serializeTeiXml(
  doc: Node,
  headerXml: string = DEFAULT_TEI_HEADER_XML
): string {
  const indentedHeader = indentXmlBlock(headerXml, 1);
  const indentedText = serializeNode(doc, 1).trimEnd();
  return `<TEI xmlns="${TEI_NS}">\n${indentedHeader}\n${indentedText}\n</TEI>`;
}

function serializeNode(node: Node, depth: number): string {
  const indent = "  ".repeat(depth);

  // Root wrapper `doc` delegates directly to its child (<text>) at the given depth
  if (node.type.name === "doc") {
    let out = "";
    node.forEach((child) => {
      out += serializeNode(child, depth);
    });
    return out;
  }

  // Map ProseMirror internal node names back to exact TEI element names
  const tagName =
    node.type.name === "tei_text"
      ? "text"
      : node.type.name === "block_quote"
        ? "quote"
        : node.type.name;

  // Build attributes (<TEI> root carries the TEI namespace)
  const attrs = formatAttrs({ ...node.attrs });

  // Empty leaf nodes (e.g., <pb/> or <lb/> milestone tags)
  if (node.isLeaf && !node.isTextblock) {
    return `${indent}<${tagName}${attrs}/>\n`;
  }

  // Textblocks (<head>, <p>, <quote>, <l>): serialize inline children with proper mark nesting
  if (node.isTextblock) {
    const inlineContent = serializeInlineChildren(node);
    return `${indent}<${tagName}${attrs}>${inlineContent}</${tagName}>\n`;
  }

  // Structural block containers (<text>, <body>, <div>, <lg>): indent children on new lines
  let blockChildren = "";
  node.forEach((child) => {
    blockChildren += serializeNode(child, depth + 1);
  });

  return `${indent}<${tagName}${attrs}>\n${blockChildren}${indent}</${tagName}>\n`;
}

/**
 * Serializes inline children of a textblock while keeping adjacent text nodes
 * that share marks wrapped inside a single properly nested XML element.
 */
function serializeInlineChildren(parent: Node): string {
  let out = "";
  let activeMarks: readonly Mark[] = [];

  parent.forEach((child) => {
    const targetMarks = child.marks;

    let keep = 0;
    while (
      keep < activeMarks.length &&
      keep < targetMarks.length &&
      activeMarks[keep].eq(targetMarks[keep])
    ) {
      keep++;
    }

    for (let i = activeMarks.length - 1; i >= keep; i--) {
      out += `</${activeMarks[i].type.name}>`;
    }

    for (let i = keep; i < targetMarks.length; i++) {
      const mark = targetMarks[i];
      out += `<${mark.type.name}${formatAttrs(mark.attrs)}>`;
    }

    activeMarks = targetMarks;

    if (child.isText) {
      out += escapeXml(child.text ?? "");
    } else if (child.isLeaf) {
      out += `<${child.type.name}${formatAttrs(child.attrs)}/>`;
    }
  });

  for (let i = activeMarks.length - 1; i >= 0; i--) {
    out += `</${activeMarks[i].type.name}>`;
  }

  return out;
}

function formatAttrs(attrs: Record<string, unknown>): string {
  return Object.entries(attrs)
    .filter(([, val]) => val !== null && val !== undefined && val !== "")
    .map(([key, val]) => ` ${key}="${escapeXml(String(val))}"`)
    .join("");
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
