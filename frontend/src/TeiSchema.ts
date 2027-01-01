import { DOMParser, Schema, type Mark, type Node } from "prosemirror-model";
import { DEFAULT_TEI_HEADER_XML, indentXmlBlock } from "./teiHeaderUtils";
import { resolveLangDirection } from "./bidiUtils";

const TEI_NS = "http://www.tei-c.org/ns/1.0";
const XML_NS = "http://www.w3.org/XML/1998/namespace";

export type ChoiceVariant = "sic-corr" | "orig-reg" | "abbr-expan";

export const CHOICE_VARIANT_TAGS: Record<
  ChoiceVariant,
  { primaryTag: string; secondaryTag: string; label: string }
> = {
  "sic-corr": {
    primaryTag: "sic",
    secondaryTag: "corr",
    label: "sic / corr (Correction)",
  },
  "orig-reg": {
    primaryTag: "orig",
    secondaryTag: "reg",
    label: "orig / reg (Regularization)",
  },
  "abbr-expan": {
    primaryTag: "abbr",
    secondaryTag: "expan",
    label: "abbr / expan (Expansion)",
  },
};

function readAttr(
  dom: HTMLElement | string,
  attrName: string,
  dataAttrName?: string
): string {
  if (typeof dom === "string") return "";
  if (attrName === "xml:lang") {
    return (
      dom.getAttributeNS?.(XML_NS, "lang") ||
      dom.getAttribute("xml:lang") ||
      dom.getAttribute("data-xml-lang") ||
      ""
    );
  }
  return (
    dom.getAttribute(attrName) ||
    (dataAttrName ? dom.getAttribute(dataAttrName) : null) ||
    ""
  );
}

function toDataAttrs(
  tagName: string,
  attrs: Record<string, unknown>
): Record<string, string> {
  const out: Record<string, string> = { "data-tei-tag": tagName };
  for (const [key, val] of Object.entries(attrs)) {
    if (val !== null && val !== undefined && val !== "") {
      const dataKey = `data-${key.replace(/:/g, "-")}`;
      out[dataKey] = String(val);
    }
  }
  return out;
}

function parseChoiceFromXmlDom(dom: HTMLElement): {
  variant: ChoiceVariant;
  primary: string;
  secondary: string;
} {
  const byTag = new Map<string, string>();
  for (const child of Array.from(dom.children)) {
    byTag.set(child.localName, child.textContent ?? "");
  }

  if (byTag.has("orig") || byTag.has("reg")) {
    return {
      variant: "orig-reg",
      primary: byTag.get("orig") ?? "",
      secondary: byTag.get("reg") ?? "",
    };
  }
  if (byTag.has("abbr") || byTag.has("expan")) {
    return {
      variant: "abbr-expan",
      primary: byTag.get("abbr") ?? "",
      secondary: byTag.get("expan") ?? "",
    };
  }
  return {
    variant: "sic-corr",
    primary: byTag.get("sic") ?? "",
    secondary: byTag.get("corr") ?? "",
  };
}

function formatGapLabel(attrs: Record<string, unknown>): string {
  const parts: string[] = [];
  if (attrs.quantity) {
    parts.push(
      attrs.unit ? `${attrs.quantity} ${attrs.unit}` : String(attrs.quantity)
    );
  }
  if (attrs.reason) {
    parts.push(String(attrs.reason));
  }
  return parts.length > 0 ? `[gap: ${parts.join(", ")}]` : "[gap]";
}

function formatChoiceLabel(attrs: Record<string, unknown>): string {
  const primary = String(attrs.primary ?? "");
  const secondary = String(attrs.secondary ?? "");
  if (primary && secondary) {
    return `${primary} → ${secondary}`;
  }
  return primary || secondary || "choice";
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
      attrs: {
        "xml:lang": { default: "" },
      },
      parseDOM: [
        {
          tag: "div[data-tei-tag='text']",
          getAttrs: (dom) => ({
            "xml:lang": readAttr(dom as HTMLElement, "xml:lang"),
          }),
        },
        {
          tag: "text",
          getAttrs: (dom) => ({
            "xml:lang": readAttr(dom as HTMLElement, "xml:lang"),
          }),
        },
      ],
      toDOM(node) {
        const lang = String(node.attrs["xml:lang"] ?? "");
        const dir = resolveLangDirection(lang);
        return [
          "div",
          {
            ...toDataAttrs("text", node.attrs),
            ...(lang ? { lang } : {}),
            ...(dir ? { dir } : {}),
          },
          0,
        ];
      },
    },
    body: {
      content: "div+",
      parseDOM: [{ tag: "div[data-tei-tag='body']" }, { tag: "body" }],
      toDOM() {
        return ["div", { "data-tei-tag": "body" }, 0];
      },
    },
    div: {
      content: "head? ((p | block_quote | lg | list | table | sp)+ div* | div+)",
      attrs: {
        type: { default: "" },
        "xml:lang": { default: "" },
      },
      parseDOM: [
        {
          tag: "section[data-tei-tag='div']",
          getAttrs: (dom) => ({
            type: readAttr(dom as HTMLElement, "data-type"),
            "xml:lang": readAttr(dom as HTMLElement, "xml:lang"),
          }),
        },
        {
          tag: "div",
          getAttrs: (dom) => ({
            type: readAttr(dom as HTMLElement, "type", "data-type"),
            "xml:lang": readAttr(dom as HTMLElement, "xml:lang"),
          }),
        },
      ],
      toDOM(node) {
        const lang = String(node.attrs["xml:lang"] ?? "");
        const dir = resolveLangDirection(lang);
        return [
          "section",
          {
            ...toDataAttrs("div", node.attrs),
            ...(lang ? { lang } : {}),
            ...(dir ? { dir } : {}),
          },
          0,
        ];
      },
    },
    head: {
      content: "inline*",
      parseDOM: [{ tag: "h2[data-tei-tag='head']" }, { tag: "head" }],
      toDOM() {
        return ["h2", { "data-tei-tag": "head", dir: "auto" }, 0];
      },
    },
    p: {
      content: "inline*",
      attrs: {
        "xml:lang": { default: "" },
      },
      parseDOM: [
        {
          tag: "p[data-tei-tag='p']",
          getAttrs: (dom) => ({
            "xml:lang": readAttr(dom as HTMLElement, "xml:lang"),
          }),
        },
        {
          tag: "p",
          getAttrs: (dom) => ({
            "xml:lang": readAttr(dom as HTMLElement, "xml:lang"),
          }),
        },
      ],
      toDOM(node) {
        const lang = String(node.attrs["xml:lang"] ?? "");
        const dir = resolveLangDirection(lang) ?? "auto";
        return [
          "p",
          {
            ...toDataAttrs("p", node.attrs),
            ...(lang ? { lang } : {}),
            dir,
          },
          0,
        ];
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
        return [
          "blockquote",
          { ...toDataAttrs("quote", node.attrs), dir: "auto" },
          0,
        ];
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
          getAttrs: (dom) => ({
            type: readAttr(dom as HTMLElement, "data-type"),
          }),
        },
        {
          tag: "lg",
          getAttrs: (dom) => ({
            type: readAttr(dom as HTMLElement, "type", "data-type"),
          }),
        },
      ],
      toDOM(node) {
        return ["div", toDataAttrs("lg", node.attrs), 0];
      },
    },
    l: {
      content: "inline*",
      parseDOM: [{ tag: "div[data-tei-tag='l']" }, { tag: "l" }],
      toDOM() {
        return ["div", { "data-tei-tag": "l", dir: "auto" }, 0];
      },
    },
    list: {
      content: "head? item+",
      attrs: {
        type: { default: "simple" },
      },
      parseDOM: [
        {
          tag: "ul[data-tei-tag='list']",
          getAttrs: (dom) => ({
            type: readAttr(dom as HTMLElement, "data-type") || "simple",
          }),
        },
        {
          tag: "list",
          getAttrs: (dom) => ({
            type: readAttr(dom as HTMLElement, "type", "data-type") || "simple",
          }),
        },
      ],
      toDOM(node) {
        return ["ul", toDataAttrs("list", node.attrs), 0];
      },
    },
    item: {
      content: "inline*",
      parseDOM: [{ tag: "li[data-tei-tag='item']" }, { tag: "item" }],
      toDOM() {
        return ["li", { "data-tei-tag": "item", dir: "auto" }, 0];
      },
    },
    table: {
      content: "row+",
      parseDOM: [{ tag: "table[data-tei-tag='table']" }, { tag: "table" }],
      toDOM() {
        return ["table", { "data-tei-tag": "table" }, ["tbody", 0]];
      },
    },
    row: {
      content: "cell+",
      attrs: {
        role: { default: "" },
      },
      parseDOM: [
        {
          tag: "tr[data-tei-tag='row']",
          getAttrs: (dom) => ({
            role: readAttr(dom as HTMLElement, "data-role"),
          }),
        },
        {
          tag: "row",
          getAttrs: (dom) => ({
            role: readAttr(dom as HTMLElement, "role", "data-role"),
          }),
        },
      ],
      toDOM(node) {
        return ["tr", toDataAttrs("row", node.attrs), 0];
      },
    },
    cell: {
      content: "inline*",
      parseDOM: [{ tag: "td[data-tei-tag='cell']" }, { tag: "cell" }],
      toDOM() {
        return ["td", { "data-tei-tag": "cell", dir: "auto" }, 0];
      },
    },
    sp: {
      content: "speaker? (p | lg)+",
      attrs: {
        who: { default: "" },
      },
      parseDOM: [
        {
          tag: "div[data-tei-tag='sp']",
          getAttrs: (dom) => ({
            who: readAttr(dom as HTMLElement, "data-who"),
          }),
        },
        {
          tag: "sp",
          getAttrs: (dom) => ({
            who: readAttr(dom as HTMLElement, "who", "data-who"),
          }),
        },
      ],
      toDOM(node) {
        return ["div", toDataAttrs("sp", node.attrs), 0];
      },
    },
    speaker: {
      content: "inline*",
      parseDOM: [{ tag: "div[data-tei-tag='speaker']" }, { tag: "speaker" }],
      toDOM() {
        return ["div", { "data-tei-tag": "speaker", dir: "auto" }, 0];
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
          getAttrs: (dom) => ({
            n: readAttr(dom as HTMLElement, "n", "data-n"),
          }),
        },
      ],
      toDOM(node) {
        return [
          "span",
          {
            ...toDataAttrs("lb", node.attrs),
            class: "tei-lb-node",
            contenteditable: "false",
          },
          [
            "span",
            { class: "tei-milestone tei-milestone-lb" },
            node.attrs.n ? `↵${node.attrs.n}` : "↵",
          ],
          ["br"],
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
    gap: {
      inline: true,
      group: "inline",
      atom: true,
      attrs: {
        reason: { default: "illegible" },
        quantity: { default: "" },
        unit: { default: "" },
      },
      parseDOM: [
        {
          tag: "span[data-tei-tag='gap']",
          getAttrs: (dom) => ({
            reason: readAttr(dom as HTMLElement, "data-reason"),
            quantity: readAttr(dom as HTMLElement, "data-quantity"),
            unit: readAttr(dom as HTMLElement, "data-unit"),
          }),
        },
        {
          tag: "gap",
          getAttrs: (dom) => ({
            reason: readAttr(dom as HTMLElement, "reason", "data-reason"),
            quantity: readAttr(dom as HTMLElement, "quantity", "data-quantity"),
            unit: readAttr(dom as HTMLElement, "unit", "data-unit"),
          }),
        },
      ],
      toDOM(node) {
        return [
          "span",
          {
            ...toDataAttrs("gap", node.attrs),
            class: "tei-milestone tei-milestone-gap",
            contenteditable: "false",
          },
          formatGapLabel(node.attrs),
        ];
      },
    },
    choice: {
      inline: true,
      group: "inline",
      atom: true,
      attrs: {
        variant: { default: "sic-corr" },
        primary: { default: "" },
        secondary: { default: "" },
      },
      parseDOM: [
        {
          tag: "span[data-tei-tag='choice']",
          getAttrs: (dom) => ({
            variant:
              (readAttr(dom as HTMLElement, "data-variant") as ChoiceVariant) ||
              "sic-corr",
            primary: readAttr(dom as HTMLElement, "data-primary"),
            secondary: readAttr(dom as HTMLElement, "data-secondary"),
          }),
        },
        {
          tag: "choice",
          getAttrs: (dom) => parseChoiceFromXmlDom(dom as HTMLElement),
        },
      ],
      toDOM(node) {
        return [
          "span",
          {
            ...toDataAttrs("choice", node.attrs),
            class: "tei-choice-pill",
            contenteditable: "false",
          },
          formatChoiceLabel(node.attrs),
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
          getAttrs: (dom) => ({
            ref: readAttr(dom as HTMLElement, "ref", "data-ref"),
          }),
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
          getAttrs: (dom) => ({
            ref: readAttr(dom as HTMLElement, "ref", "data-ref"),
          }),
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
          getAttrs: (dom) => ({
            ref: readAttr(dom as HTMLElement, "ref", "data-ref"),
          }),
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
          getAttrs: (dom) => ({
            when: readAttr(dom as HTMLElement, "data-when"),
          }),
        },
        {
          tag: "date",
          getAttrs: (dom) => ({
            when: readAttr(dom as HTMLElement, "when", "data-when"),
          }),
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
          getAttrs: (dom) => ({
            rend: readAttr(dom as HTMLElement, "data-rend") || "italic",
          }),
        },
        {
          tag: "hi",
          getAttrs: (dom) => ({
            rend: readAttr(dom as HTMLElement, "rend", "data-rend") || "italic",
          }),
        },
      ],
      toDOM(mark) {
        return ["span", toDataAttrs("hi", mark.attrs), 0];
      },
    },
    emph: {
      parseDOM: [{ tag: "span[data-tei-tag='emph']" }, { tag: "emph" }],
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
          getAttrs: (dom) => ({
            "xml:lang": readAttr(dom as HTMLElement, "xml:lang"),
          }),
        },
        {
          tag: "foreign",
          getAttrs: (dom) => ({
            "xml:lang": readAttr(dom as HTMLElement, "xml:lang"),
          }),
        },
      ],
      toDOM(mark) {
        const lang = String(mark.attrs["xml:lang"] ?? "");
        const dir = resolveLangDirection(lang) ?? "auto";
        return [
          "span",
          {
            ...toDataAttrs("foreign", mark.attrs),
            ...(lang ? { lang } : {}),
            dir,
          },
          0,
        ];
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
            place:
              readAttr(dom as HTMLElement, "place", "data-place") || "foot",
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
    add: {
      attrs: {
        place: { default: "above" },
      },
      parseDOM: [
        {
          tag: "span[data-tei-tag='add']",
          getAttrs: (dom) => ({
            place: readAttr(dom as HTMLElement, "data-place"),
          }),
        },
        {
          tag: "add",
          getAttrs: (dom) => ({
            place: readAttr(dom as HTMLElement, "place", "data-place"),
          }),
        },
      ],
      toDOM(mark) {
        return ["span", toDataAttrs("add", mark.attrs), 0];
      },
    },
    del: {
      attrs: {
        rend: { default: "strikethrough" },
      },
      parseDOM: [
        {
          tag: "span[data-tei-tag='del']",
          getAttrs: (dom) => ({
            rend: readAttr(dom as HTMLElement, "data-rend"),
          }),
        },
        {
          tag: "del",
          getAttrs: (dom) => ({
            rend: readAttr(dom as HTMLElement, "rend", "data-rend"),
          }),
        },
      ],
      toDOM(mark) {
        return ["span", toDataAttrs("del", mark.attrs), 0];
      },
    },
    unclear: {
      attrs: {
        reason: { default: "illegible" },
        cert: { default: "" },
      },
      parseDOM: [
        {
          tag: "span[data-tei-tag='unclear']",
          getAttrs: (dom) => ({
            reason: readAttr(dom as HTMLElement, "data-reason"),
            cert: readAttr(dom as HTMLElement, "data-cert"),
          }),
        },
        {
          tag: "unclear",
          getAttrs: (dom) => ({
            reason: readAttr(dom as HTMLElement, "reason", "data-reason"),
            cert: readAttr(dom as HTMLElement, "cert", "data-cert"),
          }),
        },
      ],
      toDOM(mark) {
        return ["span", toDataAttrs("unclear", mark.attrs), 0];
      },
    },
  },
});

export const INITIAL_TEI_XML = `<TEI xmlns="http://www.tei-c.org/ns/1.0">\n${indentXmlBlock(DEFAULT_TEI_HEADER_XML, 1)}\n  <text>\n    <body>\n      <div>\n        <p></p>\n      </div>\n    </body>\n  </text>\n</TEI>`;

export function parseTeiXml(xmlString: string): Node {
  const parser = DOMParser.fromSchema(teiSchema);
  const xmlDoc = new globalThis.DOMParser().parseFromString(
    xmlString,
    "application/xml"
  );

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

  const textLang = readAttr(textEl as unknown as HTMLElement, "xml:lang");
  const fragment = parser.parseSlice(textEl);
  return teiSchema.nodes.doc.createAndFill({}, [
    teiSchema.nodes.tei_text.create(
      { "xml:lang": textLang },
      fragment.content
    ),
  ])!;
}

export interface XmlSourceLocation {
  line: number;
  endLine: number;
  col: number;
  endCol: number;
  tagName: string;
  kind: "block" | "inline-node" | "mark";
  from: number;
  to: number;
}

export interface XmlTextSegment {
  line: number;
  col: number;
  from: number;
  to: number;
  rawText: string;
}

export interface SerializedTeiResult {
  xml: string;
  locations: XmlSourceLocation[];
  textSegments: XmlTextSegment[];
  headerStartLine: number;
  headerEndLine: number;
}

interface SerializerState {
  line: number;
  locations: XmlSourceLocation[];
  textSegments: XmlTextSegment[];
}

export function serializeTeiXmlWithLineMap(
  doc: Node,
  headerXml: string = DEFAULT_TEI_HEADER_XML
): SerializedTeiResult {
  const indentedHeader = indentXmlBlock(headerXml, 1);
  const headerStartLine = 2;
  const headerLineCount = indentedHeader.split("\n").length;
  const headerEndLine = headerStartLine + headerLineCount - 1;

  const state: SerializerState = {
    line: headerEndLine + 1,
    locations: [],
    textSegments: [],
  };

  const indentedText = serializeNode(doc, 1, 0, state).trimEnd();
  const xml = `<TEI xmlns="${TEI_NS}">\n${indentedHeader}\n${indentedText}\n</TEI>`;

  return {
    xml,
    locations: state.locations,
    textSegments: state.textSegments,
    headerStartLine,
    headerEndLine,
  };
}

export function serializeTeiXml(
  doc: Node,
  headerXml: string = DEFAULT_TEI_HEADER_XML
): string {
  return serializeTeiXmlWithLineMap(doc, headerXml).xml;
}

function serializeNode(
  node: Node,
  depth: number,
  pos: number,
  state: SerializerState
): string {
  const indent = "  ".repeat(depth);

  // Root wrapper `doc` delegates directly to its child (<text>) at pos 0
  if (node.type.name === "doc") {
    let out = "";
    let childPos = 0;
    node.forEach((child) => {
      out += serializeNode(child, depth, childPos, state);
      childPos += child.nodeSize;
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

  // Empty leaf nodes (e.g., <pb/>, <lb/>, <gap/>)
  if (node.isLeaf && !node.isTextblock) {
    const line = state.line;
    const snippet = `<${tagName}${attrs}/>`;
    const col = indent.length + 1;
    state.locations.push({
      line,
      endLine: line,
      col,
      endCol: col + snippet.length,
      tagName,
      kind: "inline-node",
      from: pos,
      to: pos + node.nodeSize,
    });
    state.line += 1;
    return `${indent}${snippet}\n`;
  }

  // Textblocks (<head>, <p>, <quote>, <l>, <item>, <cell>, <speaker>): inline children
  if (node.isTextblock) {
    const line = state.line;
    const openTag = `<${tagName}${attrs}>`;
    const closeTag = `</${tagName}>`;
    const col = indent.length + 1;
    const inlineStartCol = col + openTag.length;
    const inlineContent = serializeInlineChildren(
      node,
      pos + 1,
      line,
      inlineStartCol,
      state
    );
    state.locations.push({
      line,
      endLine: line,
      col,
      endCol: inlineStartCol + inlineContent.length + closeTag.length,
      tagName,
      kind: "block",
      from: pos,
      to: pos + node.nodeSize,
    });
    state.line += 1;
    return `${indent}${openTag}${inlineContent}${closeTag}\n`;
  }

  // Structural block containers (<text>, <body>, <div>, <lg>, <list>, <table>, <row>, <sp>)
  const startLine = state.line;
  const openTag = `<${tagName}${attrs}>`;
  const col = indent.length + 1;
  state.line += 1;

  let blockChildren = "";
  let childPos = pos + 1;
  node.forEach((child) => {
    blockChildren += serializeNode(child, depth + 1, childPos, state);
    childPos += child.nodeSize;
  });

  const endLine = state.line;
  state.line += 1;

  state.locations.push({
    line: startLine,
    endLine,
    col,
    endCol: col + openTag.length,
    tagName,
    kind: "block",
    from: pos,
    to: pos + node.nodeSize,
  });

  return `${indent}${openTag}\n${blockChildren}${indent}</${tagName}>\n`;
}

function serializeChoiceNode(node: Node): string {
  const variant =
    (node.attrs.variant as ChoiceVariant) in CHOICE_VARIANT_TAGS
      ? (node.attrs.variant as ChoiceVariant)
      : "sic-corr";
  const { primaryTag, secondaryTag } = CHOICE_VARIANT_TAGS[variant];
  const primary = escapeXml(String(node.attrs.primary ?? ""));
  const secondary = escapeXml(String(node.attrs.secondary ?? ""));
  return `<choice><${primaryTag}>${primary}</${primaryTag}><${secondaryTag}>${secondary}</${secondaryTag}></choice>`;
}

/**
 * Serializes inline children of a textblock while keeping adjacent text nodes
 * that share marks wrapped inside a single properly nested XML element,
 * recording exact line/column source locations for marks and inline atom nodes.
 */
function serializeInlineChildren(
  parent: Node,
  contentStartPos: number,
  line: number,
  startCol: number,
  state: SerializerState
): string {
  let out = "";
  let activeMarks: readonly Mark[] = [];
  const openMarkStack: { tagName: string; openCol: number; openFrom: number }[] =
    [];
  let childPos = contentStartPos;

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
      const closingTag = `</${activeMarks[i].type.name}>`;
      out += closingTag;
      const popped = openMarkStack.pop();
      if (popped) {
        state.locations.push({
          line,
          endLine: line,
          col: popped.openCol,
          endCol: startCol + out.length,
          tagName: popped.tagName,
          kind: "mark",
          from: popped.openFrom,
          to: childPos,
        });
      }
    }

    for (let i = keep; i < targetMarks.length; i++) {
      const mark = targetMarks[i];
      const openCol = startCol + out.length;
      out += `<${mark.type.name}${formatAttrs(mark.attrs)}>`;
      openMarkStack.push({
        tagName: mark.type.name,
        openCol,
        openFrom: childPos,
      });
    }

    activeMarks = targetMarks;

    if (child.isText) {
      const rawText = child.text ?? "";
      const col = startCol + out.length;
      if (rawText.length > 0) {
        state.textSegments.push({
          line,
          col,
          from: childPos,
          to: childPos + child.nodeSize,
          rawText,
        });
      }
      out += escapeXml(rawText);
    } else if (child.type.name === "choice") {
      const col = startCol + out.length;
      const snippet = serializeChoiceNode(child);
      out += snippet;
      state.locations.push({
        line,
        endLine: line,
        col,
        endCol: col + snippet.length,
        tagName: "choice",
        kind: "inline-node",
        from: childPos,
        to: childPos + child.nodeSize,
      });
    } else if (child.isLeaf) {
      const col = startCol + out.length;
      const snippet = `<${child.type.name}${formatAttrs(child.attrs)}/>`;
      out += snippet;
      state.locations.push({
        line,
        endLine: line,
        col,
        endCol: col + snippet.length,
        tagName: child.type.name,
        kind: "inline-node",
        from: childPos,
        to: childPos + child.nodeSize,
      });
    }

    childPos += child.nodeSize;
  });

  for (let i = activeMarks.length - 1; i >= 0; i--) {
    out += `</${activeMarks[i].type.name}>`;
    const popped = openMarkStack.pop();
    if (popped) {
      state.locations.push({
        line,
        endLine: line,
        col: popped.openCol,
        endCol: startCol + out.length,
        tagName: popped.tagName,
        kind: "mark",
        from: popped.openFrom,
        to: childPos,
      });
    }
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
