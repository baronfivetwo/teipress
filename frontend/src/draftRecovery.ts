export interface RecoveryDraft {
  xml: string;
  fileName: string;
  savedAt: string;
}

const DRAFT_STORAGE_KEY = "teipress-draft-v1";

export function loadRecoveryDraft(): RecoveryDraft | null {
  try {
    const raw = window.localStorage.getItem(DRAFT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<RecoveryDraft>;
    if (
      typeof parsed.xml === "string" &&
      parsed.xml.trim().length > 0 &&
      typeof parsed.fileName === "string" &&
      typeof parsed.savedAt === "string"
    ) {
      return {
        xml: parsed.xml,
        fileName: parsed.fileName,
        savedAt: parsed.savedAt,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function saveRecoveryDraft(xml: string, fileName: string): void {
  try {
    const payload: RecoveryDraft = {
      xml,
      fileName,
      savedAt: new Date().toISOString(),
    };
    window.localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore quota or storage errors
  }
}

export function clearRecoveryDraft(): void {
  try {
    window.localStorage.removeItem(DRAFT_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}
