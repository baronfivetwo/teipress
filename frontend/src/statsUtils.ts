import type { Mark, Node } from "prosemirror-model";
import { TEI_TAG_MAP } from "./teiTagRegistry";
import type { AuthorityCollection } from "./teiAuthorityUtils";

export interface TagCountItem {
  name: string;
  label: string;
  count: number;
  accentColor: string;
}

export interface DocumentStats {
  words: number;
  charsWithSpaces: number;
  charsWithoutSpaces: number;
  readingMinutes: number;
  sections: number;
  paragraphs: number;
  headings: number;
  blockQuotes: number;
  lineGroups: number;
  lists: number;
  tables: number;
  speeches: number;
  pageBreaks: number;
  totalAnnotations: number;
  tagCounts: TagCountItem[];
  totalAuthorities: number;
  referencedAuthorities: number;
}

export function computeDocumentStats(
  doc: Node,
  authorities: AuthorityCollection,
  refCounts: Record<string, number>
): DocumentStats {
  const textChunks: string[] = [];
  let sections = 0;
  let paragraphs = 0;
  let headings = 0;
  let blockQuotes = 0;
  let lineGroups = 0;
  let lists = 0;
  let tables = 0;
  let speeches = 0;
  let pageBreaks = 0;

  const annotationCounts: Record<string, number> = {};
  const bump = (name: string) => {
    annotationCounts[name] = (annotationCounts[name] ?? 0) + 1;
  };

  doc.descendants((node) => {
    switch (node.type.name) {
      case "div":
        sections++;
        break;
      case "p":
        paragraphs++;
        break;
      case "head":
        headings++;
        break;
      case "block_quote":
        blockQuotes++;
        break;
      case "lg":
        lineGroups++;
        break;
      case "list":
        lists++;
        break;
      case "table":
        tables++;
        break;
      case "sp":
        speeches++;
        break;
      case "pb":
        pageBreaks++;
        bump("pb");
        break;
      case "lb":
        bump("lb");
        break;
      case "gap":
        bump("gap");
        break;
      case "choice": {
        bump("choice");
        const primary = String(node.attrs.primary ?? "").trim();
        if (primary) textChunks.push(primary);
        break;
      }
      default:
        break;
    }

    if (node.isTextblock) {
      let prevMarks: readonly Mark[] = [];
      node.forEach((child) => {
        if (child.isText && child.text) {
          textChunks.push(child.text);
        }
        // Count each mark once per contiguous span inside the textblock
        for (const mark of child.marks) {
          if (!prevMarks.some((pm) => pm.eq(mark))) {
            bump(mark.type.name);
          }
        }
        prevMarks = child.marks;
      });
    }
  });

  const combinedText = textChunks.join(" ").trim();
  const words = combinedText ? combinedText.split(/\s+/).filter(Boolean).length : 0;
  const rawText = textChunks.join("");
  const charsWithSpaces = rawText.length;
  const charsWithoutSpaces = rawText.replace(/\s+/g, "").length;
  const readingMinutes = words > 0 ? Math.max(1, Math.ceil(words / 220)) : 0;

  const tagCounts: TagCountItem[] = Object.entries(annotationCounts)
    .map(([name, count]) => ({
      name,
      label: TEI_TAG_MAP[name]?.label ?? name,
      count,
      accentColor: TEI_TAG_MAP[name]?.accentColor ?? "#64748b",
    }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

  const totalAnnotations = tagCounts.reduce((acc, item) => acc + item.count, 0);

  const allEntries = [
    ...authorities.persons.map((e) => `persName:#${e.id}`),
    ...authorities.places.map((e) => `placeName:#${e.id}`),
    ...authorities.orgs.map((e) => `orgName:#${e.id}`),
  ];
  const referencedAuthorities = allEntries.filter(
    (key) => (refCounts[key] ?? 0) > 0
  ).length;

  return {
    words,
    charsWithSpaces,
    charsWithoutSpaces,
    readingMinutes,
    sections,
    paragraphs,
    headings,
    blockQuotes,
    lineGroups,
    lists,
    tables,
    speeches,
    pageBreaks,
    totalAnnotations,
    tagCounts,
    totalAuthorities: allEntries.length,
    referencedAuthorities,
  };
}
