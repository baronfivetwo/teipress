import { useEffect, useMemo, useRef, useState } from "react";
import {
  UNICODE_BLOCKS,
  createKeyId,
  extractCharsFromText,
  formatCodepoints,
  formatKeycapGlyph,
  getBlockCharacters,
  isCombiningGlyph,
  parseImportedPalettesJson,
  parseSpecialCharInput,
  type PaletteDirection,
  type SpecialCharKey,
  type SpecialCharPalette,
} from "./specialCharsUtils";

type BuilderTab = "blocks" | "extract" | "manual";

interface TeiKeyboardBuilderModalProps {
  existingPalettes: SpecialCharPalette[];
  onCreatePalette: (palette: SpecialCharPalette) => void;
  onImportPalettes: (palettes: SpecialCharPalette[]) => void;
  onClose: () => void;
}

export function TeiKeyboardBuilderModal({
  existingPalettes,
  onCreatePalette,
  onImportPalettes,
  onClose,
}: TeiKeyboardBuilderModalProps) {
  const [name, setName] = useState("");
  const [dir, setDir] = useState<PaletteDirection>("ltr");
  const [cloneSourceId, setCloneSourceId] = useState("");
  const [keys, setKeys] = useState<SpecialCharKey[]>([]);

  const [activeTab, setActiveTab] = useState<BuilderTab>("blocks");
  const [selectedBlockId, setSelectedBlockId] = useState(UNICODE_BLOCKS[0].id);
  const [blockFilter, setBlockFilter] = useState("");

  const [sampleText, setSampleText] = useState("");
  const [nonAsciiOnly, setNonAsciiOnly] = useState(true);

  const [manualInput, setManualInput] = useState("");
  const [manualLabel, setManualLabel] = useState("");

  const [statusMessage, setStatusMessage] = useState<{
    text: string;
    isError?: boolean;
  } | null>(null);

  const importInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const selectedBlock = useMemo(
    () =>
      UNICODE_BLOCKS.find((b) => b.id === selectedBlockId) ?? UNICODE_BLOCKS[0],
    [selectedBlockId]
  );

  const blockChars = useMemo(() => {
    const all = getBlockCharacters(selectedBlock);
    const q = blockFilter.trim().toLowerCase();
    if (!q) return all;
    return all.filter(
      (item) =>
        item.char.toLowerCase().includes(q) ||
        item.name.toLowerCase().includes(q)
    );
  }, [selectedBlock, blockFilter]);

  const selectedCharSet = useMemo(
    () => new Set(keys.map((k) => k.char)),
    [keys]
  );

  const parsedManualChar = useMemo(
    () => parseSpecialCharInput(manualInput),
    [manualInput]
  );

  const handleCloneChange = (sourceId: string) => {
    setCloneSourceId(sourceId);
    setStatusMessage(null);
    if (!sourceId) {
      setKeys([]);
      return;
    }
    const source = existingPalettes.find((p) => p.id === sourceId);
    if (!source) return;
    setKeys(
      source.keys.map((k) => ({
        id: createKeyId("clone"),
        char: k.char,
        name: k.name,
      }))
    );
    setDir(source.dir ?? "ltr");
    if (!name.trim()) {
      setName(`${source.name} (Custom)`);
    }
    setStatusMessage({
      text: `Loaded ${source.keys.length} keys from "${source.name}" as a starting template.`,
    });
  };

  const handleToggleBlockChar = (entry: SpecialCharKey) => {
    setStatusMessage(null);
    setKeys((prev) => {
      if (prev.some((k) => k.char === entry.char)) {
        return prev.filter((k) => k.char !== entry.char);
      }
      return [
        ...prev,
        { id: createKeyId("blk"), char: entry.char, name: entry.name },
      ];
    });
  };

  const handleExtractFromText = () => {
    setStatusMessage(null);
    const extracted = extractCharsFromText(sampleText, nonAsciiOnly);
    if (extracted.length === 0) {
      setStatusMessage({
        text: nonAsciiOnly
          ? "No special (non-ASCII) characters found in that text. Uncheck the filter to include ASCII characters."
          : "Paste some text first to extract characters.",
        isError: true,
      });
      return;
    }
    let addedCount = 0;
    setKeys((prev) => {
      const existing = new Set(prev.map((k) => k.char));
      const fresh = extracted.filter((k) => !existing.has(k.char));
      addedCount = fresh.length;
      return [...prev, ...fresh];
    });
    setStatusMessage({
      text:
        addedCount > 0
          ? `Added ${addedCount} unique character${addedCount === 1 ? "" : "s"} from pasted text.`
          : "All characters from that passage are already in your keyboard.",
    });
  };

  const handleAddManual = (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMessage(null);
    const parsed = parseSpecialCharInput(manualInput);
    if (!parsed) {
      setStatusMessage({
        text: "Enter a glyph, short sequence, or Unicode codepoint (e.g. U+017F).",
        isError: true,
      });
      return;
    }
    if (selectedCharSet.has(parsed)) {
      setStatusMessage({
        text: `${formatKeycapGlyph(parsed)} (${formatCodepoints(parsed)}) is already in this keyboard.`,
        isError: true,
      });
      return;
    }
    const entry: SpecialCharKey = {
      id: createKeyId("man"),
      char: parsed,
      name: manualLabel.trim() || formatCodepoints(parsed),
    };
    setKeys((prev) => [...prev, entry]);
    setManualInput("");
    setManualLabel("");
    setStatusMessage({
      text: `Added ${formatKeycapGlyph(entry.char)} (${formatCodepoints(entry.char)}).`,
    });
  };

  const handleMoveKey = (id: string, delta: -1 | 1) => {
    setKeys((prev) => {
      const idx = prev.findIndex((k) => k.id === id);
      if (idx < 0) return prev;
      const target = idx + delta;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      const [moved] = next.splice(idx, 1);
      next.splice(target, 0, moved);
      return next;
    });
  };

  const handleRemoveKey = (id: string) => {
    setKeys((prev) => prev.filter((k) => k.id !== id));
  };

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const text = await file.text();
      const imported = parseImportedPalettesJson(text);
      onImportPalettes(imported);
      onClose();
    } catch (err) {
      setStatusMessage({
        text:
          err instanceof Error
            ? err.message
            : "Could not parse imported keyboard JSON.",
        isError: true,
      });
    }
  };

  const handleSaveKeyboard = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setStatusMessage({
        text: "Please enter a name for your custom keyboard.",
        isError: true,
      });
      return;
    }
    if (keys.length === 0) {
      setStatusMessage({
        text: "Add at least one character key before saving.",
        isError: true,
      });
      return;
    }
    onCreatePalette({
      id: createKeyId("custom-kb"),
      name: trimmed,
      builtIn: false,
      dir,
      keys,
    });
    onClose();
  };

  return (
    <div
      className="tei-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Build Custom Special-Character Keyboard"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="tei-modal tei-kb-builder-modal">
        <div className="tei-modal-header">
          <div>
            <h2 className="tei-modal-title">Build Custom Keyboard</h2>
            <p className="tei-kb-builder-subtitle">
              Create a persistent custom character set from Unicode blocks,
              sample manuscript text, a cloned preset, or an eScriptorium /
              TeiPress JSON file.
            </p>
          </div>
          <button
            type="button"
            className="tei-outline-close"
            onClick={onClose}
            aria-label="Close Keyboard Builder"
          >
            ×
          </button>
        </div>

        <form className="tei-kb-builder-body" onSubmit={handleSaveKeyboard}>
          {/* Top Metadata Row */}
          <div className="tei-kb-builder-meta">
            <label className="tei-char-kb-field tei-kb-builder-name-field">
              <span>Keyboard Name</span>
              <input
                type="text"
                className="tei-inspector-input"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Old Church Slavonic, Coptic Papyri, MS Bodley 123"
                autoFocus
              />
            </label>

            <label className="tei-char-kb-field">
              <span>Script Direction</span>
              <select
                className="tei-inspector-input"
                value={dir}
                onChange={(e) => setDir(e.target.value as PaletteDirection)}
              >
                <option value="ltr">Left-to-Right (LTR)</option>
                <option value="rtl">Right-to-Left (RTL)</option>
              </select>
            </label>

            <label className="tei-char-kb-field">
              <span>Start From Template</span>
              <select
                className="tei-inspector-input"
                value={cloneSourceId}
                onChange={(e) => handleCloneChange(e.target.value)}
              >
                <option value="">Blank Keyboard</option>
                {existingPalettes.map((p) => (
                  <option key={p.id} value={p.id}>
                    Clone: {p.name} ({p.keys.length})
                  </option>
                ))}
              </select>
            </label>
          </div>

          {/* Add Keys Tabs */}
          <div className="tei-kb-builder-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "blocks"}
              className={`tei-view-tab ${activeTab === "blocks" ? "is-active" : ""}`}
              onClick={() => setActiveTab("blocks")}
            >
              Browse Unicode Blocks
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "extract"}
              className={`tei-view-tab ${activeTab === "extract" ? "is-active" : ""}`}
              onClick={() => setActiveTab("extract")}
            >
              Extract from Sample Text
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "manual"}
              className={`tei-view-tab ${activeTab === "manual" ? "is-active" : ""}`}
              onClick={() => setActiveTab("manual")}
            >
              Manual Glyph / U+Codepoint
            </button>
          </div>

          {/* Tab Panel: Browse Unicode Blocks */}
          {activeTab === "blocks" && (
            <div className="tei-kb-builder-panel">
              <div className="tei-kb-builder-block-bar">
                <select
                  className="tei-schema-select"
                  aria-label="Unicode block"
                  value={selectedBlock.id}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setSelectedBlockId(nextId);
                    setBlockFilter("");
                    const found = UNICODE_BLOCKS.find((b) => b.id === nextId);
                    if (found?.dir === "rtl" && keys.length === 0) {
                      setDir("rtl");
                    }
                  }}
                >
                  {UNICODE_BLOCKS.map((block) => (
                    <option key={block.id} value={block.id}>
                      {block.name}
                    </option>
                  ))}
                </select>
                <input
                  type="search"
                  className="tei-char-kb-filter"
                  value={blockFilter}
                  onChange={(e) => setBlockFilter(e.target.value)}
                  placeholder="Filter hex (e.g. 017F)…"
                  aria-label="Filter Unicode block"
                />
                <span className="tei-kb-builder-hint">
                  Click any glyph to add or remove it
                </span>
              </div>

              <div
                className="tei-kb-builder-block-grid"
                dir={selectedBlock.dir === "rtl" ? "rtl" : "ltr"}
              >
                {blockChars.map((entry) => {
                  const isPicked = selectedCharSet.has(entry.char);
                  return (
                    <button
                      key={entry.id}
                      type="button"
                      className={`tei-char-key tei-kb-block-key ${
                        isPicked ? "is-picked" : ""
                      } ${isCombiningGlyph(entry.char) ? "is-combining" : ""}`}
                      aria-pressed={isPicked}
                      onClick={() => handleToggleBlockChar(entry)}
                      title={`${entry.name} — click to ${isPicked ? "remove" : "add"}`}
                    >
                      {formatKeycapGlyph(entry.char)}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Tab Panel: Extract from Sample Text */}
          {activeTab === "extract" && (
            <div className="tei-kb-builder-panel">
              <textarea
                className="tei-inspector-input tei-kb-builder-textarea"
                rows={4}
                value={sampleText}
                onChange={(e) => setSampleText(e.target.value)}
                placeholder="Paste any excerpt from your manuscript or reference edition to extract all unique special characters…"
              />
              <div className="tei-kb-builder-extract-actions">
                <label className="tei-char-kb-checkbox">
                  <input
                    type="checkbox"
                    checked={nonAsciiOnly}
                    onChange={(e) => setNonAsciiOnly(e.target.checked)}
                  />
                  <span>Extract non-ASCII / special characters only</span>
                </label>
                <button
                  type="button"
                  className="tei-file-btn tei-file-btn-primary"
                  onClick={handleExtractFromText}
                  disabled={!sampleText.trim()}
                >
                  Extract Keys
                </button>
              </div>
            </div>
          )}

          {/* Tab Panel: Manual Glyph / Codepoint */}
          {activeTab === "manual" && (
            <div className="tei-kb-builder-panel">
              <div className="tei-char-kb-add-form">
                <label className="tei-char-kb-field">
                  <span>Glyph or Unicode Codepoint</span>
                  <input
                    type="text"
                    className="tei-inspector-input"
                    value={manualInput}
                    onChange={(e) => setManualInput(e.target.value)}
                    placeholder="e.g. Ⲁ, ꝑ, or U+2C80"
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleAddManual(e);
                      }
                    }}
                  />
                </label>
                <label className="tei-char-kb-field tei-char-kb-field-name">
                  <span>Label / Description (optional)</span>
                  <input
                    type="text"
                    className="tei-inspector-input"
                    value={manualLabel}
                    onChange={(e) => setManualLabel(e.target.value)}
                    placeholder="e.g. Coptic Capital Alfa"
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleAddManual(e);
                      }
                    }}
                  />
                </label>
                {parsedManualChar && (
                  <span className="tei-char-kb-preview-badge">
                    <strong>{formatKeycapGlyph(parsedManualChar)}</strong>
                    <code>{formatCodepoints(parsedManualChar)}</code>
                  </span>
                )}
                <button
                  type="button"
                  className="tei-file-btn tei-file-btn-primary"
                  onClick={handleAddManual}
                  disabled={!parsedManualChar}
                >
                  + Add Key
                </button>
              </div>
            </div>
          )}

          {/* Assembled Draft Preview */}
          <div className="tei-kb-builder-preview">
            <div className="tei-kb-builder-preview-header">
              <span className="tei-char-kb-title">
                Draft Keys ({keys.length}) {dir === "rtl" ? "· RTL" : "· LTR"}
              </span>
              {keys.length > 0 && (
                <button
                  type="button"
                  className="tei-char-kb-clear-recent"
                  onClick={() => setKeys([])}
                >
                  Clear All
                </button>
              )}
            </div>

            {keys.length > 0 ? (
              <div
                className="tei-char-kb-grid tei-kb-builder-draft-grid"
                dir={dir}
              >
                {keys.map((entry, idx) => (
                  <div
                    key={entry.id}
                    className="tei-char-key-wrap is-customizing"
                  >
                    <span
                      className={`tei-char-key ${isCombiningGlyph(entry.char) ? "is-combining" : ""}`}
                      title={`${entry.name} (${formatCodepoints(entry.char)})`}
                    >
                      {formatKeycapGlyph(entry.char)}
                    </span>
                    <div className="tei-char-key-edit-bar" dir="ltr">
                      <button
                        type="button"
                        className="tei-char-key-micro"
                        disabled={
                          dir === "rtl" ? idx === keys.length - 1 : idx === 0
                        }
                        onClick={() =>
                          handleMoveKey(entry.id, dir === "rtl" ? 1 : -1)
                        }
                        title="Move left"
                      >
                        ←
                      </button>
                      <button
                        type="button"
                        className="tei-char-key-micro"
                        disabled={
                          dir === "rtl" ? idx === 0 : idx === keys.length - 1
                        }
                        onClick={() =>
                          handleMoveKey(entry.id, dir === "rtl" ? -1 : 1)
                        }
                        title="Move right"
                      >
                        →
                      </button>
                      <button
                        type="button"
                        className="tei-char-key-micro is-danger"
                        onClick={() => handleRemoveKey(entry.id)}
                        title="Remove key"
                      >
                        ×
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="tei-char-kb-empty">
                No keys added yet. Pick glyphs from a Unicode block, extract
                them from sample text, or clone a built-in preset above.
              </div>
            )}
          </div>

          {statusMessage && (
            <div
              className={`tei-char-kb-status ${statusMessage.isError ? "is-error" : ""}`}
              role={statusMessage.isError ? "alert" : "status"}
            >
              {statusMessage.text}
            </div>
          )}

          {/* Footer Actions */}
          <div className="tei-kb-builder-footer">
            <div className="tei-kb-builder-footer-left">
              <button
                type="button"
                className="tei-file-btn"
                onClick={() => importInputRef.current?.click()}
                title="Import a TeiPress or eScriptorium virtual keyboard JSON file"
              >
                Import TeiPress / eScriptorium JSON…
              </button>
              <input
                ref={importInputRef}
                type="file"
                accept=".json,application/json"
                className="tei-sr-only"
                onChange={(e) => void handleImportJson(e)}
              />
            </div>

            <div className="tei-kb-builder-footer-right">
              <button
                type="button"
                className="tei-file-btn"
                onClick={onClose}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="tei-file-btn tei-file-btn-primary"
                disabled={!name.trim() || keys.length === 0}
              >
                Create Custom Keyboard
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
