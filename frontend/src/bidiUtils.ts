export type DocumentDirection = "auto" | "ltr" | "rtl";

const DOC_DIR_STORAGE_KEY = "teipress.docDirection.v1";

const RTL_PRIMARY_LANGS = new Set([
  "ar",
  "arc",
  "arz",
  "ckb",
  "dv",
  "fa",
  "he",
  "iw",
  "ji",
  "jpa",
  "khw",
  "ks",
  "mzn",
  "nqo",
  "pnb",
  "prs",
  "ps",
  "sam",
  "sd",
  "syc",
  "syr",
  "tmr",
  "ug",
  "ur",
  "yi",
]);

const RTL_SCRIPT_SUBTAGS = new Set([
  "arab",
  "armi",
  "hebr",
  "mand",
  "nkoo",
  "phnx",
  "samr",
  "syrc",
  "thaa",
]);

export function isRtlLanguage(lang?: string | null): boolean {
  if (!lang) return false;
  const normalized = lang.trim().toLowerCase().replace(/_/g, "-");
  if (!normalized) return false;
  const parts = normalized.split("-");
  if (RTL_PRIMARY_LANGS.has(parts[0])) return true;
  return parts.slice(1).some((sub) => RTL_SCRIPT_SUBTAGS.has(sub));
}

export function resolveLangDirection(
  lang?: string | null
): "rtl" | "ltr" | undefined {
  if (!lang || !lang.trim()) return undefined;
  return isRtlLanguage(lang) ? "rtl" : "ltr";
}

export function hasStrongRtlChars(text: string): boolean {
  // Hebrew, Arabic, Syriac, Thaana, NKo, Samaritan, Mandaic, Imperial Aramaic, Phoenician
  return /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF\u{10800}-\u{109FF}]/u.test(
    text
  );
}

export function loadDocumentDirection(): DocumentDirection {
  try {
    const saved = window.localStorage.getItem(DOC_DIR_STORAGE_KEY);
    if (saved === "auto" || saved === "ltr" || saved === "rtl") {
      return saved;
    }
  } catch {
    // Ignore storage errors
  }
  return "auto";
}

export function saveDocumentDirection(dir: DocumentDirection): void {
  try {
    window.localStorage.setItem(DOC_DIR_STORAGE_KEY, dir);
  } catch {
    // Ignore storage errors
  }
}
