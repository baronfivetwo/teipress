export type TeiTagKind = "mark" | "milestone" | "block";
export type TeiTagGroup = "entities" | "editorial" | "milestones" | "structure";

export interface TeiAttrDefinition {
  name: string;
  label: string;
  type: "text" | "select";
  placeholder?: string;
  options?: { value: string; label: string }[];
  allowCustom?: boolean;
}

export interface TeiTagDefinition {
  name: string;
  label: string;
  kind: TeiTagKind;
  group: TeiTagGroup;
  description: string;
  accentColor: string;
  shortcut?: string;
  defaultAttrs?: Record<string, string>;
  attrs: TeiAttrDefinition[];
}

export const TEI_TAG_REGISTRY: TeiTagDefinition[] = [
  // Entities (inline marks) — Okabe-Ito color-blind-safe accents
  {
    name: "persName",
    label: "persName",
    kind: "mark",
    group: "entities",
    description: "Personal name",
    accentColor: "#E69F00",
    attrs: [
      { name: "ref", label: "@ref", type: "text", placeholder: "#ishmael" },
    ],
  },
  {
    name: "placeName",
    label: "placeName",
    kind: "mark",
    group: "entities",
    description: "Geographic or place name",
    accentColor: "#009E73",
    attrs: [
      { name: "ref", label: "@ref", type: "text", placeholder: "#nantucket" },
    ],
  },
  {
    name: "orgName",
    label: "orgName",
    kind: "mark",
    group: "entities",
    description: "Organization name",
    accentColor: "#0072B2",
    attrs: [
      { name: "ref", label: "@ref", type: "text", placeholder: "#org-id" },
    ],
  },
  {
    name: "date",
    label: "date",
    kind: "mark",
    group: "entities",
    description: "Calendar date or temporal expression",
    accentColor: "#CC79A7",
    attrs: [
      { name: "when", label: "@when", type: "text", placeholder: "1851-10-18" },
    ],
  },

  // Editorial / formatting (inline marks)
  {
    name: "hi",
    label: "hi",
    kind: "mark",
    group: "editorial",
    description: "Typographically distinct / highlighted text",
    accentColor: "#D55E00",
    shortcut: "Mod-i",
    defaultAttrs: { rend: "italic" },
    attrs: [
      {
        name: "rend",
        label: "@rend",
        type: "select",
        options: [
          { value: "italic", label: "italic" },
          { value: "bold", label: "bold" },
          { value: "underline", label: "underline" },
          { value: "superscript", label: "superscript" },
          { value: "small-caps", label: "small-caps" },
        ],
      },
    ],
  },
  {
    name: "emph",
    label: "emph",
    kind: "mark",
    group: "editorial",
    description: "Linguistically emphasized text",
    accentColor: "#CC79A7",
    attrs: [],
  },
  {
    name: "foreign",
    label: "foreign",
    kind: "mark",
    group: "editorial",
    description: "Word or phrase in another language",
    accentColor: "#56B4E9",
    attrs: [
      { name: "xml:lang", label: "@xml:lang", type: "text", placeholder: "fr" },
    ],
  },
  {
    name: "term",
    label: "term",
    kind: "mark",
    group: "editorial",
    description: "Technical or glossary term",
    accentColor: "#0072B2",
    attrs: [
      { name: "ref", label: "@ref", type: "text", placeholder: "#term-id" },
      { name: "type", label: "@type", type: "text", placeholder: "nautical" },
    ],
  },
  {
    name: "note",
    label: "note",
    kind: "mark",
    group: "editorial",
    description: "Inline editorial or textual note",
    accentColor: "#D4B800",
    defaultAttrs: { place: "foot" },
    attrs: [
      {
        name: "place",
        label: "@place",
        type: "select",
        options: [
          { value: "foot", label: "foot" },
          { value: "end", label: "end" },
          { value: "margin", label: "margin" },
          { value: "inline", label: "inline" },
        ],
      },
      {
        name: "type",
        label: "@type",
        type: "select",
        allowCustom: true,
        placeholder: "Custom note type",
        options: [
          { value: "", label: "(none)" },
          { value: "editorial", label: "editorial" },
          { value: "authorial", label: "authorial" },
          { value: "textual", label: "textual" },
          { value: "explanatory", label: "explanatory" },
          { value: "bibliographic", label: "bibliographic" },
          { value: "translation", label: "translation" },
        ],
      },
    ],
  },
  {
    name: "quote",
    label: "quote",
    kind: "mark",
    group: "editorial",
    description: "Inline quotation within a paragraph or line",
    accentColor: "#D55E00",
    attrs: [
      { name: "source", label: "@source", type: "text", placeholder: "#bibl-id" },
      { name: "type", label: "@type", type: "text", placeholder: "epigraph" },
    ],
  },

  // Milestones (inline atomic leaf nodes)
  {
    name: "lb",
    label: "lb/",
    kind: "milestone",
    group: "milestones",
    description: "Line beginning (<lb/>)",
    accentColor: "#64748b",
    shortcut: "Shift-Enter",
    attrs: [
      { name: "n", label: "@n", type: "text", placeholder: "1" },
    ],
  },
  {
    name: "pb",
    label: "pb/",
    kind: "milestone",
    group: "milestones",
    description: "Page beginning (<pb/>)",
    accentColor: "#475569",
    attrs: [
      { name: "n", label: "@n", type: "text", placeholder: "2" },
      { name: "facs", label: "@facs", type: "text", placeholder: "#page-2" },
    ],
  },

  // Structure (block nodes)
  {
    name: "p",
    label: "p",
    kind: "block",
    group: "structure",
    description: "Paragraph",
    accentColor: "#334155",
    attrs: [],
  },
  {
    name: "head",
    label: "head",
    kind: "block",
    group: "structure",
    description: "Section heading",
    accentColor: "#334155",
    attrs: [],
  },
  {
    name: "lg",
    label: "lg",
    kind: "block",
    group: "structure",
    description: "Line group / verse stanza",
    accentColor: "#334155",
    defaultAttrs: { type: "stanza" },
    attrs: [
      {
        name: "type",
        label: "@type",
        type: "select",
        allowCustom: true,
        placeholder: "Custom line group type",
        options: [
          { value: "", label: "(none)" },
          { value: "stanza", label: "stanza" },
          { value: "couplet", label: "couplet" },
          { value: "tercet", label: "tercet" },
          { value: "quatrain", label: "quatrain" },
          { value: "sonnet", label: "sonnet" },
          { value: "refrain", label: "refrain" },
          { value: "canto", label: "canto" },
        ],
      },
    ],
  },
  {
    name: "l",
    label: "l",
    kind: "block",
    group: "structure",
    description: "Verse line inside <lg>",
    accentColor: "#334155",
    attrs: [],
  },
  {
    name: "div",
    label: "div",
    kind: "block",
    group: "structure",
    description: "Text division (chapter, section, letter)",
    accentColor: "#334155",
    defaultAttrs: { type: "section" },
    attrs: [
      {
        name: "type",
        label: "@type",
        type: "select",
        allowCustom: true,
        placeholder: "Custom division type",
        options: [
          { value: "", label: "(none)" },
          { value: "chapter", label: "chapter" },
          { value: "section", label: "section" },
          { value: "part", label: "part" },
          { value: "book", label: "book" },
          { value: "volume", label: "volume" },
          { value: "preface", label: "preface" },
          { value: "introduction", label: "introduction" },
          { value: "prologue", label: "prologue" },
          { value: "epilogue", label: "epilogue" },
          { value: "letter", label: "letter" },
          { value: "entry", label: "entry" },
          { value: "poem", label: "poem" },
          { value: "act", label: "act" },
          { value: "scene", label: "scene" },
          { value: "appendix", label: "appendix" },
        ],
      },
    ],
  },
];

export const TEI_TAG_MAP: Record<string, TeiTagDefinition> = Object.fromEntries(
  TEI_TAG_REGISTRY.map((tag) => [tag.name, tag])
);

export const TEI_MARK_TAGS = TEI_TAG_REGISTRY.filter((t) => t.kind === "mark");
export const TEI_MILESTONE_TAGS = TEI_TAG_REGISTRY.filter((t) => t.kind === "milestone");
export const TEI_BLOCK_TAGS = TEI_TAG_REGISTRY.filter((t) => t.kind === "block");
