export type TeiTagKind = "mark" | "milestone" | "choice" | "block";
export type TeiTagGroup =
  | "entities"
  | "inline"
  | "editorial"
  | "milestones"
  | "structure";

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

  // General inline / formatting marks
  {
    name: "hi",
    label: "hi",
    kind: "mark",
    group: "inline",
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
    group: "inline",
    description: "Linguistically emphasized text",
    accentColor: "#CC79A7",
    attrs: [],
  },
  {
    name: "foreign",
    label: "foreign",
    kind: "mark",
    group: "inline",
    description: "Word or phrase in another language (supports RTL xml:lang)",
    accentColor: "#56B4E9",
    attrs: [
      {
        name: "xml:lang",
        label: "@xml:lang",
        type: "select",
        allowCustom: true,
        placeholder: "BCP-47 code (e.g. he, ar, syr, grc, la)",
        options: [
          { value: "", label: "(none)" },
          { value: "he", label: "he — Hebrew (RTL)" },
          { value: "ar", label: "ar — Arabic (RTL)" },
          { value: "syr", label: "syr — Syriac / Aramaic (RTL)" },
          { value: "arc", label: "arc — Imperial Aramaic (RTL)" },
          { value: "fa", label: "fa — Persian (RTL)" },
          { value: "yi", label: "yi — Yiddish (RTL)" },
          { value: "grc", label: "grc — Ancient / Koine Greek" },
          { value: "la", label: "la — Latin" },
          { value: "ga", label: "ga — Irish" },
          { value: "sga", label: "sga — Old Irish" },
          { value: "cy", label: "cy — Welsh" },
          { value: "wlm", label: "wlm — Middle Welsh" },
          { value: "fr", label: "fr — French" },
          { value: "de", label: "de — German" },
        ],
      },
    ],
  },
  {
    name: "term",
    label: "term",
    kind: "mark",
    group: "inline",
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
    group: "inline",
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
    group: "inline",
    description: "Inline quotation within a paragraph or line",
    accentColor: "#D55E00",
    attrs: [
      { name: "source", label: "@source", type: "text", placeholder: "#bibl-id" },
      { name: "type", label: "@type", type: "text", placeholder: "epigraph" },
    ],
  },

  // Editorial & textual criticism
  {
    name: "add",
    label: "add",
    kind: "mark",
    group: "editorial",
    description: "Scribal or authorial addition (<add>)",
    accentColor: "#009E73",
    defaultAttrs: { place: "above" },
    attrs: [
      {
        name: "place",
        label: "@place",
        type: "select",
        allowCustom: true,
        placeholder: "Custom placement",
        options: [
          { value: "", label: "(none)" },
          { value: "above", label: "above" },
          { value: "below", label: "below" },
          { value: "inline", label: "inline" },
          { value: "margin", label: "margin" },
          { value: "top", label: "top" },
          { value: "bottom", label: "bottom" },
          { value: "overleaf", label: "overleaf" },
        ],
      },
    ],
  },
  {
    name: "del",
    label: "del",
    kind: "mark",
    group: "editorial",
    description: "Deleted or crossed-out passage (<del>)",
    accentColor: "#D55E00",
    defaultAttrs: { rend: "strikethrough" },
    attrs: [
      {
        name: "rend",
        label: "@rend",
        type: "select",
        allowCustom: true,
        placeholder: "Custom deletion style",
        options: [
          { value: "", label: "(none)" },
          { value: "strikethrough", label: "strikethrough" },
          { value: "overstrike", label: "overstrike" },
          { value: "erasure", label: "erasure" },
          { value: "subpunction", label: "subpunction" },
        ],
      },
    ],
  },
  {
    name: "unclear",
    label: "unclear",
    kind: "mark",
    group: "editorial",
    description: "Illegible, faded, or uncertain reading (<unclear>)",
    accentColor: "#CC79A7",
    defaultAttrs: { reason: "illegible" },
    attrs: [
      {
        name: "reason",
        label: "@reason",
        type: "select",
        allowCustom: true,
        placeholder: "Custom reason",
        options: [
          { value: "", label: "(none)" },
          { value: "illegible", label: "illegible" },
          { value: "faded", label: "faded" },
          { value: "damaged", label: "damaged" },
          { value: "smudged", label: "smudged" },
          { value: "torn", label: "torn" },
        ],
      },
      {
        name: "cert",
        label: "@cert",
        type: "select",
        options: [
          { value: "", label: "(none)" },
          { value: "high", label: "high" },
          { value: "medium", label: "medium" },
          { value: "low", label: "low" },
          { value: "unknown", label: "unknown" },
        ],
      },
    ],
  },
  {
    name: "choice",
    label: "choice",
    kind: "choice",
    group: "editorial",
    description: "Dual reading (<sic>/<corr>, <orig>/<reg>, or <abbr>/<expan>)",
    accentColor: "#0072B2",
    attrs: [],
  },
  {
    name: "gap",
    label: "gap/",
    kind: "milestone",
    group: "editorial",
    description: "Omitted or missing material (<gap/>)",
    accentColor: "#E69F00",
    defaultAttrs: { reason: "illegible" },
    attrs: [
      {
        name: "reason",
        label: "@reason",
        type: "select",
        allowCustom: true,
        placeholder: "Custom reason",
        options: [
          { value: "", label: "(none)" },
          { value: "illegible", label: "illegible" },
          { value: "damaged", label: "damaged" },
          { value: "omitted", label: "omitted" },
          { value: "cancelled", label: "cancelled" },
          { value: "lost", label: "lost" },
        ],
      },
      { name: "quantity", label: "@quantity", type: "text", placeholder: "3" },
      {
        name: "unit",
        label: "@unit",
        type: "select",
        allowCustom: true,
        placeholder: "Custom unit",
        options: [
          { value: "", label: "(none)" },
          { value: "chars", label: "chars" },
          { value: "words", label: "words" },
          { value: "lines", label: "lines" },
          { value: "pages", label: "pages" },
        ],
      },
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
    attrs: [
      {
        name: "xml:lang",
        label: "@xml:lang",
        type: "select",
        allowCustom: true,
        placeholder: "Paragraph language (e.g. he, ar, syr, en)",
        options: [
          { value: "", label: "(auto / inherit)" },
          { value: "he", label: "he — Hebrew (RTL)" },
          { value: "ar", label: "ar — Arabic (RTL)" },
          { value: "syr", label: "syr — Syriac / Aramaic (RTL)" },
          { value: "arc", label: "arc — Imperial Aramaic (RTL)" },
          { value: "fa", label: "fa — Persian (RTL)" },
          { value: "yi", label: "yi — Yiddish (RTL)" },
          { value: "en", label: "en — English (LTR)" },
          { value: "grc", label: "grc — Ancient / Koine Greek (LTR)" },
          { value: "la", label: "la — Latin (LTR)" },
          { value: "ga", label: "ga — Irish (LTR)" },
          { value: "cy", label: "cy — Welsh (LTR)" },
        ],
      },
    ],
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
    name: "list",
    label: "list",
    kind: "block",
    group: "structure",
    description: "List of items (<list><item>…</item></list>)",
    accentColor: "#334155",
    defaultAttrs: { type: "simple" },
    attrs: [
      {
        name: "type",
        label: "@type",
        type: "select",
        allowCustom: true,
        placeholder: "Custom list type",
        options: [
          { value: "", label: "(none)" },
          { value: "simple", label: "simple" },
          { value: "bulleted", label: "bulleted" },
          { value: "ordered", label: "ordered" },
          { value: "gloss", label: "gloss" },
        ],
      },
    ],
  },
  {
    name: "table",
    label: "table",
    kind: "block",
    group: "structure",
    description: "TEI table (<table><row><cell>…</cell></row></table>)",
    accentColor: "#334155",
    attrs: [],
  },
  {
    name: "sp",
    label: "sp",
    kind: "block",
    group: "structure",
    description: "Dramatic speech (<sp @who><speaker>…</speaker><p>…</p></sp>)",
    accentColor: "#E69F00",
    attrs: [
      { name: "who", label: "@who", type: "text", placeholder: "#ishmael" },
    ],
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
      {
        name: "xml:lang",
        label: "@xml:lang",
        type: "select",
        allowCustom: true,
        placeholder: "Section language (e.g. he, ar, syr, en, la)",
        options: [
          { value: "", label: "(inherit)" },
          { value: "en", label: "en — English (LTR)" },
          { value: "he", label: "he — Hebrew (RTL)" },
          { value: "ar", label: "ar — Arabic (RTL)" },
          { value: "syr", label: "syr — Syriac / Aramaic (RTL)" },
          { value: "arc", label: "arc — Imperial Aramaic (RTL)" },
          { value: "fa", label: "fa — Persian (RTL)" },
          { value: "yi", label: "yi — Yiddish (RTL)" },
          { value: "grc", label: "grc — Ancient / Koine Greek (LTR)" },
          { value: "la", label: "la — Latin (LTR)" },
          { value: "ga", label: "ga — Irish (LTR)" },
          { value: "cy", label: "cy — Welsh (LTR)" },
        ],
      },
    ],
  },
];

export const TEI_TAG_MAP: Record<string, TeiTagDefinition> = Object.fromEntries(
  TEI_TAG_REGISTRY.map((tag) => [tag.name, tag])
);

export const TEI_MARK_TAGS = TEI_TAG_REGISTRY.filter((t) => t.kind === "mark");
export const TEI_MILESTONE_TAGS = TEI_TAG_REGISTRY.filter(
  (t) => t.kind === "milestone" && t.group === "milestones"
);
export const TEI_BLOCK_TAGS = TEI_TAG_REGISTRY.filter((t) => t.kind === "block");
