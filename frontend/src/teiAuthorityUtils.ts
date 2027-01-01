import {
  getDirectChildByLocalName,
  parseXmlDocument,
  serializeXmlElement,
} from "./teiHeaderUtils";

const XML_NS = "http://www.w3.org/XML/1998/namespace";

export type AuthorityKind = "person" | "place" | "org";

export interface AuthorityEntry {
  kind: AuthorityKind;
  id: string;
  name: string;
  note: string;
}

export interface AuthorityCollection {
  persons: AuthorityEntry[];
  places: AuthorityEntry[];
  orgs: AuthorityEntry[];
}

interface KindMapping {
  descTag: "particDesc" | "settingDesc";
  listTag: "listPerson" | "listPlace" | "listOrg";
  itemTag: "person" | "place" | "org";
  nameTag: "persName" | "placeName" | "orgName";
  markName: "persName" | "placeName" | "orgName";
  label: string;
  pluralLabel: string;
}

export const AUTHORITY_KIND_MAP: Record<AuthorityKind, KindMapping> = {
  person: {
    descTag: "particDesc",
    listTag: "listPerson",
    itemTag: "person",
    nameTag: "persName",
    markName: "persName",
    label: "Person",
    pluralLabel: "People",
  },
  place: {
    descTag: "settingDesc",
    listTag: "listPlace",
    itemTag: "place",
    nameTag: "placeName",
    markName: "placeName",
    label: "Place",
    pluralLabel: "Places",
  },
  org: {
    descTag: "particDesc",
    listTag: "listOrg",
    itemTag: "org",
    nameTag: "orgName",
    markName: "orgName",
    label: "Organization",
    pluralLabel: "Organizations",
  },
};

export function markNameToAuthorityKind(markName: string): AuthorityKind | null {
  if (markName === "persName") return "person";
  if (markName === "placeName") return "place";
  if (markName === "orgName") return "org";
  return null;
}

export function getEntriesByKind(
  collection: AuthorityCollection,
  kind: AuthorityKind
): AuthorityEntry[] {
  if (kind === "person") return collection.persons;
  if (kind === "place") return collection.places;
  return collection.orgs;
}

export function getAllAuthorityIds(collection: AuthorityCollection): Set<string> {
  const ids = new Set<string>();
  for (const e of collection.persons) ids.add(e.id);
  for (const e of collection.places) ids.add(e.id);
  for (const e of collection.orgs) ids.add(e.id);
  return ids;
}

/**
 * Converts arbitrary text into a valid XML NCName suitable for @xml:id.
 */
export function slugifyXmlId(raw: string, fallbackPrefix = "entity"): string {
  const cleaned = raw
    .trim()
    .replace(/^#+/, "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/^[-.]+|[-.]+$/g, "");

  if (!cleaned) return fallbackPrefix;
  if (/^[0-9]/.test(cleaned)) return `${fallbackPrefix}-${cleaned}`;
  return cleaned;
}

export function generateUniqueXmlId(
  raw: string,
  existingIds: Set<string>,
  fallbackPrefix = "entity"
): string {
  const base = slugifyXmlId(raw, fallbackPrefix);
  if (!existingIds.has(base)) return base;

  let suffix = 2;
  while (existingIds.has(`${base}-${suffix}`)) {
    suffix++;
  }
  return `${base}-${suffix}`;
}

export function isValidXmlId(id: string): boolean {
  return /^[A-Za-z_][A-Za-z0-9._-]*$/.test(id);
}

function readXmlId(el: Element): string {
  return (
    el.getAttributeNS?.(XML_NS, "id") ||
    el.getAttribute("xml:id") ||
    ""
  ).trim();
}

function setXmlId(el: Element, id: string) {
  el.setAttribute("xml:id", id);
}

function createEl(doc: Document, ns: string | null, name: string): Element {
  return ns ? doc.createElementNS(ns, name) : doc.createElement(name);
}

function parseList(
  container: Element | null,
  kind: AuthorityKind
): AuthorityEntry[] {
  if (!container) return [];
  const cfg = AUTHORITY_KIND_MAP[kind];
  const entries: AuthorityEntry[] = [];

  for (const child of Array.from(container.children)) {
    if (child.localName !== cfg.listTag) continue;
    for (const item of Array.from(child.children)) {
      if (item.localName !== cfg.itemTag) continue;
      const id = readXmlId(item);
      if (!id) continue;
      const nameEl = getDirectChildByLocalName(item, cfg.nameTag);
      const noteEl = getDirectChildByLocalName(item, "note");
      entries.push({
        kind,
        id,
        name: (nameEl?.textContent ?? "").trim() || id,
        note: (noteEl?.textContent ?? "").trim(),
      });
    }
  }

  return entries;
}

export function parseAuthoritiesFromHeader(headerXml: string): AuthorityCollection {
  const empty: AuthorityCollection = { persons: [], places: [], orgs: [] };
  try {
    const xmlDoc = parseXmlDocument(headerXml);
    const headerEl = xmlDoc.documentElement;
    if (!headerEl || headerEl.localName !== "teiHeader") return empty;

    const profileDesc = getDirectChildByLocalName(headerEl, "profileDesc");
    if (!profileDesc) return empty;

    const particDesc = getDirectChildByLocalName(profileDesc, "particDesc");
    const settingDesc = getDirectChildByLocalName(profileDesc, "settingDesc");

    return {
      persons: parseList(particDesc, "person"),
      places: parseList(settingDesc, "place"),
      orgs: parseList(particDesc, "org"),
    };
  } catch {
    return empty;
  }
}

function ensureProfileDesc(xmlDoc: Document, headerEl: Element): Element {
  const existing = getDirectChildByLocalName(headerEl, "profileDesc");
  if (existing) return existing;

  const ns = headerEl.namespaceURI;
  const profileDesc = createEl(xmlDoc, ns, "profileDesc");
  // Insert before <xenoData> or <revisionDesc> to maintain valid TEI P5 order
  const anchor =
    getDirectChildByLocalName(headerEl, "xenoData") ??
    getDirectChildByLocalName(headerEl, "revisionDesc");
  headerEl.insertBefore(profileDesc, anchor);
  return profileDesc;
}

function ensureDescAndList(
  xmlDoc: Document,
  headerEl: Element,
  kind: AuthorityKind
): Element {
  const cfg = AUTHORITY_KIND_MAP[kind];
  const ns = headerEl.namespaceURI;
  const profileDesc = ensureProfileDesc(xmlDoc, headerEl);

  let descEl = getDirectChildByLocalName(profileDesc, cfg.descTag);
  if (!descEl) {
    descEl = createEl(xmlDoc, ns, cfg.descTag);
    profileDesc.appendChild(descEl);
  }

  let listEl = getDirectChildByLocalName(descEl, cfg.listTag);
  if (!listEl) {
    listEl = createEl(xmlDoc, ns, cfg.listTag);
    descEl.appendChild(listEl);
  }

  return listEl;
}

function pruneEmptyAncestors(headerEl: Element, kind: AuthorityKind) {
  const cfg = AUTHORITY_KIND_MAP[kind];
  const profileDesc = getDirectChildByLocalName(headerEl, "profileDesc");
  if (!profileDesc) return;

  const descEl = getDirectChildByLocalName(profileDesc, cfg.descTag);
  if (descEl) {
    const listEl = getDirectChildByLocalName(descEl, cfg.listTag);
    if (listEl && listEl.children.length === 0) {
      descEl.removeChild(listEl);
    }
    if (descEl.children.length === 0) {
      profileDesc.removeChild(descEl);
    }
  }

  if (profileDesc.children.length === 0) {
    headerEl.removeChild(profileDesc);
  }
}

/**
 * Adds a new entity or updates an existing entity (by `previousId ?? entry.id`) inside
 * <teiHeader><profileDesc>, preserving all other header content.
 */
export function upsertAuthorityInHeader(
  headerXml: string,
  entry: AuthorityEntry,
  previousId?: string
): string {
  const xmlDoc = parseXmlDocument(headerXml);
  const headerEl = xmlDoc.documentElement;
  if (!headerEl || headerEl.localName !== "teiHeader") {
    throw new Error("Header XML must have a root <teiHeader> element.");
  }

  const cleanId = entry.id.trim();
  if (!isValidXmlId(cleanId)) {
    throw new Error(
      `Invalid xml:id "${cleanId}". Must start with a letter or underscore and contain only letters, digits, '.', '-', or '_'.`
    );
  }

  const cfg = AUTHORITY_KIND_MAP[entry.kind];
  const ns = headerEl.namespaceURI;
  const listEl = ensureDescAndList(xmlDoc, headerEl, entry.kind);

  const lookupId = (previousId ?? cleanId).trim();
  let itemEl: Element | null = null;
  for (const child of Array.from(listEl.children)) {
    if (child.localName === cfg.itemTag && readXmlId(child) === lookupId) {
      itemEl = child;
      break;
    }
  }

  if (!itemEl) {
    itemEl = createEl(xmlDoc, ns, cfg.itemTag);
    listEl.appendChild(itemEl);
  }

  setXmlId(itemEl, cleanId);

  let nameEl = getDirectChildByLocalName(itemEl, cfg.nameTag);
  if (!nameEl) {
    nameEl = createEl(xmlDoc, ns, cfg.nameTag);
    itemEl.insertBefore(nameEl, itemEl.firstChild);
  }
  nameEl.textContent = entry.name.trim() || cleanId;

  const existingNoteEl = getDirectChildByLocalName(itemEl, "note");
  const trimmedNote = entry.note.trim();
  if (trimmedNote) {
    if (existingNoteEl) {
      existingNoteEl.textContent = trimmedNote;
    } else {
      const noteEl = createEl(xmlDoc, ns, "note");
      noteEl.textContent = trimmedNote;
      itemEl.appendChild(noteEl);
    }
  } else if (existingNoteEl) {
    itemEl.removeChild(existingNoteEl);
  }

  return serializeXmlElement(headerEl, 0, true);
}

/**
 * Deletes an entity by kind & xml:id from <teiHeader>, pruning any empty <list*>,
 * <particDesc>, <settingDesc>, or <profileDesc> wrappers to remain TEI P5 schema-valid.
 */
export function deleteAuthorityFromHeader(
  headerXml: string,
  kind: AuthorityKind,
  id: string
): string {
  const xmlDoc = parseXmlDocument(headerXml);
  const headerEl = xmlDoc.documentElement;
  if (!headerEl || headerEl.localName !== "teiHeader") {
    return headerXml;
  }

  const cfg = AUTHORITY_KIND_MAP[kind];
  const profileDesc = getDirectChildByLocalName(headerEl, "profileDesc");
  const descEl = getDirectChildByLocalName(profileDesc, cfg.descTag);
  const listEl = getDirectChildByLocalName(descEl, cfg.listTag);

  if (listEl) {
    for (const child of Array.from(listEl.children)) {
      if (child.localName === cfg.itemTag && readXmlId(child) === id) {
        listEl.removeChild(child);
        break;
      }
    }
  }

  pruneEmptyAncestors(headerEl, kind);
  return serializeXmlElement(headerEl, 0, true);
}
