const TEI_NS = "http://www.tei-c.org/ns/1.0";

export interface TeiHeaderMetadata {
  title: string;
  author: string;
  editor: string;
  publicationStmt: string;
  sourceDesc: string;
}

export interface ParsedHeaderState {
  metadata: TeiHeaderMetadata;
  publicationStmtIsComplex: boolean;
  sourceDescIsComplex: boolean;
  extraSections: string[];
  parseError: string | null;
}

export const DEFAULT_TEI_HEADER_XML = [
  "<teiHeader>",
  "  <fileDesc>",
  "    <titleStmt>",
  "      <title>Untitled</title>",
  "    </titleStmt>",
  "    <publicationStmt>",
  "      <p>Unpublished</p>",
  "    </publicationStmt>",
  "    <sourceDesc>",
  "      <p>Born digital</p>",
  "    </sourceDesc>",
  "  </fileDesc>",
  "</teiHeader>",
].join("\n");

export function parseXmlDocument(xmlString: string): Document {
  const xmlDoc = new globalThis.DOMParser().parseFromString(
    xmlString,
    "application/xml"
  );
  const parseError = xmlDoc.querySelector("parsererror");
  if (parseError) {
    throw new Error(
      `Invalid XML: ${parseError.textContent?.trim() || "parse error"}`
    );
  }
  return xmlDoc;
}

export function getDirectChildByLocalName(
  parent: Element | null,
  localName: string
): Element | null {
  if (!parent) return null;
  for (const child of Array.from(parent.children)) {
    if (child.localName === localName) {
      return child;
    }
  }
  return null;
}

function hasOnlySimpleParagraph(container: Element | null): boolean {
  if (!container) return true;
  const elements = Array.from(container.children);
  if (elements.length === 0) return true;
  if (elements.length === 1 && elements[0].localName === "p") {
    return elements[0].children.length === 0;
  }
  return false;
}

function escapeXmlText(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function escapeXmlAttr(str: string): string {
  return escapeXmlText(str).replace(/"/g, "&quot;");
}

export function serializeXmlElement(
  el: Element,
  depth: number,
  stripTeiXmlns = true
): string {
  const indent = "  ".repeat(depth);
  const tagName = el.tagName;

  const attrParts: string[] = [];
  for (const attr of Array.from(el.attributes)) {
    if (stripTeiXmlns && attr.name === "xmlns" && attr.value === TEI_NS) {
      continue;
    }
    attrParts.push(` ${attr.name}="${escapeXmlAttr(attr.value)}"`);
  }
  const attrs = attrParts.join("");

  const childNodes = Array.from(el.childNodes).filter((n) => {
    if (n.nodeType === Node.TEXT_NODE) {
      return (n.textContent ?? "").trim() !== "" || el.children.length === 0;
    }
    return (
      n.nodeType === Node.ELEMENT_NODE ||
      n.nodeType === Node.COMMENT_NODE ||
      n.nodeType === Node.CDATA_SECTION_NODE
    );
  });

  if (childNodes.length === 0) {
    return `${indent}<${tagName}${attrs}/>`;
  }

  const hasElementChildren = childNodes.some(
    (n) => n.nodeType === Node.ELEMENT_NODE
  );

  // Leaf/text-only element (e.g., <title>, <author>, <p>): keep on a single line
  if (!hasElementChildren) {
    let inline = "";
    for (const child of childNodes) {
      if (child.nodeType === Node.TEXT_NODE) {
        inline += escapeXmlText(child.textContent ?? "");
      } else if (child.nodeType === Node.COMMENT_NODE) {
        inline += `<!--${child.textContent ?? ""}-->`;
      } else if (child.nodeType === Node.CDATA_SECTION_NODE) {
        inline += `<![CDATA[${child.textContent ?? ""}]]>`;
      }
    }
    return `${indent}<${tagName}${attrs}>${inline}</${tagName}>`;
  }

  // Mixed inline content (text + inline child elements like <p>Text <date>1851</date></p>)
  const hasNonWhitespaceText = Array.from(el.childNodes).some(
    (n) => n.nodeType === Node.TEXT_NODE && (n.textContent ?? "").trim() !== ""
  );
  if (hasNonWhitespaceText) {
    const serializer = new XMLSerializer();
    let inner = "";
    for (const child of Array.from(el.childNodes)) {
      if (child.nodeType === Node.TEXT_NODE) {
        inner += escapeXmlText(child.textContent ?? "");
      } else if (child.nodeType === Node.ELEMENT_NODE) {
        let serialized = serializer.serializeToString(child);
        if (stripTeiXmlns) {
          serialized = serialized.replace(` xmlns="${TEI_NS}"`, "");
        }
        inner += serialized;
      } else if (child.nodeType === Node.COMMENT_NODE) {
        inner += `<!--${child.textContent ?? ""}-->`;
      }
    }
    return `${indent}<${tagName}${attrs}>${inner}</${tagName}>`;
  }

  // Structural container with element children
  const lines: string[] = [`${indent}<${tagName}${attrs}>`];
  for (const child of childNodes) {
    if (child.nodeType === Node.ELEMENT_NODE) {
      lines.push(serializeXmlElement(child as Element, depth + 1, stripTeiXmlns));
    } else if (child.nodeType === Node.COMMENT_NODE) {
      lines.push(`${"  ".repeat(depth + 1)}<!--${child.textContent ?? ""}-->`);
    }
  }
  lines.push(`${indent}</${tagName}>`);
  return lines.join("\n");
}

/**
 * Extracts and normalizes <teiHeader> from a full <TEI> document (or returns the default
 * header when opening a standalone <text> fragment).
 */
export function extractTeiHeader(xmlString: string): string {
  const xmlDoc = parseXmlDocument(xmlString);
  const headerEl =
    xmlDoc.getElementsByTagNameNS(TEI_NS, "teiHeader")[0] ??
    xmlDoc.getElementsByTagName("teiHeader")[0];

  if (!headerEl) {
    return DEFAULT_TEI_HEADER_XML;
  }

  return serializeXmlElement(headerEl, 0, true);
}

/**
 * Validates raw <teiHeader> XML entered by the user. Returns null if well-formed.
 */
export function validateRawHeaderXml(headerXml: string): string | null {
  try {
    const xmlDoc = parseXmlDocument(headerXml);
    const root = xmlDoc.documentElement;
    if (!root || root.localName !== "teiHeader") {
      return "Header XML must have a root <teiHeader> element.";
    }
    return null;
  } catch (err) {
    return err instanceof Error ? err.message : "Invalid <teiHeader> XML.";
  }
}

/**
 * Parses editable <fileDesc> metadata fields out of a <teiHeader> XML string while
 * reporting any complex markup or additional header sections that will be preserved.
 */
export function parseHeaderMetadata(headerXml: string): ParsedHeaderState {
  const fallback: TeiHeaderMetadata = {
    title: "",
    author: "",
    editor: "",
    publicationStmt: "",
    sourceDesc: "",
  };

  try {
    const xmlDoc = parseXmlDocument(headerXml);
    const headerEl = xmlDoc.documentElement;
    if (!headerEl || headerEl.localName !== "teiHeader") {
      return {
        metadata: fallback,
        publicationStmtIsComplex: false,
        sourceDescIsComplex: false,
        extraSections: [],
        parseError: "Expected a root <teiHeader> element.",
      };
    }

    const extraSections = Array.from(headerEl.children)
      .map((el) => el.localName)
      .filter((name) => name !== "fileDesc");

    const fileDesc = getDirectChildByLocalName(headerEl, "fileDesc");
    const titleStmt = getDirectChildByLocalName(fileDesc, "titleStmt");
    const publicationStmt = getDirectChildByLocalName(fileDesc, "publicationStmt");
    const sourceDesc = getDirectChildByLocalName(fileDesc, "sourceDesc");

    const titleEl = getDirectChildByLocalName(titleStmt, "title");
    const authorEl = getDirectChildByLocalName(titleStmt, "author");
    const editorEl = getDirectChildByLocalName(titleStmt, "editor");

    const pubIsComplex = !hasOnlySimpleParagraph(publicationStmt);
    const sourceIsComplex = !hasOnlySimpleParagraph(sourceDesc);

    const pubP = getDirectChildByLocalName(publicationStmt, "p");
    const sourceP = getDirectChildByLocalName(sourceDesc, "p");

    return {
      metadata: {
        title: titleEl?.textContent ?? "",
        author: authorEl?.textContent ?? "",
        editor: editorEl?.textContent ?? "",
        publicationStmt: pubIsComplex ? "" : (pubP?.textContent ?? ""),
        sourceDesc: sourceIsComplex ? "" : (sourceP?.textContent ?? ""),
      },
      publicationStmtIsComplex: pubIsComplex,
      sourceDescIsComplex: sourceIsComplex,
      extraSections,
      parseError: null,
    };
  } catch (err) {
    return {
      metadata: fallback,
      publicationStmtIsComplex: false,
      sourceDescIsComplex: false,
      extraSections: [],
      parseError:
        err instanceof Error ? err.message : "Failed to parse <teiHeader>.",
    };
  }
}

function createEl(doc: Document, ns: string | null, name: string): Element {
  return ns ? doc.createElementNS(ns, name) : doc.createElement(name);
}

/**
 * Updates a single <fileDesc> metadata field inside `headerXml` while preserving all
 * other elements, attributes, comments, and sections (<encodingDesc>, <profileDesc>, etc.).
 */
export function updateHeaderMetadataField(
  headerXml: string,
  field: keyof TeiHeaderMetadata,
  value: string
): string {
  const xmlDoc = parseXmlDocument(headerXml);
  const headerEl = xmlDoc.documentElement;
  if (!headerEl || headerEl.localName !== "teiHeader") {
    return headerXml;
  }

  const ns = headerEl.namespaceURI;

  let fileDesc = getDirectChildByLocalName(headerEl, "fileDesc");
  if (!fileDesc) {
    fileDesc = createEl(xmlDoc, ns, "fileDesc");
    headerEl.insertBefore(fileDesc, headerEl.firstChild);
  }

  const ensureTitleStmt = (): Element => {
    let titleStmt = getDirectChildByLocalName(fileDesc, "titleStmt");
    if (!titleStmt) {
      titleStmt = createEl(xmlDoc, ns, "titleStmt");
      fileDesc!.insertBefore(titleStmt, fileDesc!.firstChild);
    }
    return titleStmt;
  };

  if (field === "title") {
    const titleStmt = ensureTitleStmt();
    let titleEl = getDirectChildByLocalName(titleStmt, "title");
    if (!titleEl) {
      titleEl = createEl(xmlDoc, ns, "title");
      titleStmt.insertBefore(titleEl, titleStmt.firstChild);
    }
    titleEl.textContent = value;
  } else if (field === "author" || field === "editor") {
    const titleStmt = ensureTitleStmt();
    let targetEl = getDirectChildByLocalName(titleStmt, field);
    if (!value.trim()) {
      if (targetEl) {
        titleStmt.removeChild(targetEl);
      }
    } else {
      if (!targetEl) {
        targetEl = createEl(xmlDoc, ns, field);
        // Keep clean TEI order inside <titleStmt>: <title>, <author>, <editor>, ...
        const titleEl = getDirectChildByLocalName(titleStmt, "title");
        const authorEl = getDirectChildByLocalName(titleStmt, "author");
        if (field === "author" && titleEl) {
          titleStmt.insertBefore(targetEl, titleEl.nextSibling);
        } else if (field === "editor" && (authorEl || titleEl)) {
          const anchor = authorEl ?? titleEl;
          titleStmt.insertBefore(targetEl, anchor!.nextSibling);
        } else {
          titleStmt.appendChild(targetEl);
        }
      }
      targetEl.textContent = value;
    }
  } else if (field === "publicationStmt") {
    let pubStmt = getDirectChildByLocalName(fileDesc, "publicationStmt");
    if (!pubStmt) {
      pubStmt = createEl(xmlDoc, ns, "publicationStmt");
      const sourceDesc = getDirectChildByLocalName(fileDesc, "sourceDesc");
      fileDesc.insertBefore(pubStmt, sourceDesc);
    }
    let pEl = getDirectChildByLocalName(pubStmt, "p");
    if (!pEl) {
      pEl = createEl(xmlDoc, ns, "p");
      pubStmt.appendChild(pEl);
    }
    pEl.textContent = value;
  } else if (field === "sourceDesc") {
    let sourceDesc = getDirectChildByLocalName(fileDesc, "sourceDesc");
    if (!sourceDesc) {
      sourceDesc = createEl(xmlDoc, ns, "sourceDesc");
      fileDesc.appendChild(sourceDesc);
    }
    let pEl = getDirectChildByLocalName(sourceDesc, "p");
    if (!pEl) {
      pEl = createEl(xmlDoc, ns, "p");
      sourceDesc.appendChild(pEl);
    }
    pEl.textContent = value;
  }

  return serializeXmlElement(headerEl, 0, true);
}

/**
 * Indents every line of a <teiHeader> XML block by `depth` two-space levels for embedding
 * cleanly inside <TEI xmlns="http://www.tei-c.org/ns/1.0">.
 */
export function indentXmlBlock(xml: string, depth: number): string {
  const prefix = "  ".repeat(depth);
  return xml
    .trim()
    .split(/\r?\n/)
    .map((line) => (line.trim() ? `${prefix}${line}` : ""))
    .join("\n");
}
