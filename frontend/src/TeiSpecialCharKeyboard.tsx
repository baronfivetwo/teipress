import { useEffect, useMemo, useRef, useState } from "react";
import type { EditorView } from "prosemirror-view";
import {
  createKeyId,
  formatCodepoints,
  formatKeycapGlyph,
  getBuiltInPaletteById,
  isCombiningGlyph,
  loadSpecialCharStore,
  parseImportedPalettesJson,
  parseSpecialCharInput,
  recordRecentChar,
  saveSpecialCharStore,
  serializeCustomPalettesBundleToJson,
  serializePaletteToJson,
  type PaletteDirection,
  type SpecialCharKey,
  type SpecialCharPalette,
  type SpecialCharStore,
} from "./specialCharsUtils";
import { confirmAction } from "./tauriBridge";
import { saveExportFile } from "./fileUtils";
import { TeiKeyboardBuilderModal } from "./TeiKeyboardBuilderModal";

const BUILD_CUSTOM_SENTINEL = "__build_custom__";

interface TeiSpecialCharKeyboardProps {
  view: EditorView | null;
  onClose: () => void;
}

function insertIntoActiveControlOrEditor(
  char: string,
  view: EditorView | null,
  keyboardContainer: HTMLElement | null
): void {
  const active = document.activeElement;
  const isTextInput =
    active instanceof HTMLTextAreaElement ||
    (active instanceof HTMLInputElement &&
      (active.type === "text" ||
        active.type === "search" ||
        active.type === "url" ||
        active.type === "email" ||
        !active.type));

  if (
    isTextInput &&
    active instanceof HTMLElement &&
    !active.hasAttribute("readonly") &&
    !active.hasAttribute("disabled") &&
    !(keyboardContainer && keyboardContainer.contains(active))
  ) {
    const start = active.selectionStart ?? active.value.length;
    const end = active.selectionEnd ?? active.value.length;
    const nextValue =
      active.value.slice(0, start) + char + active.value.slice(end);
    const proto =
      active instanceof HTMLTextAreaElement
        ? window.HTMLTextAreaElement.prototype
        : window.HTMLInputElement.prototype;
    const valueSetter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
    if (valueSetter) {
      valueSetter.call(active, nextValue);
    } else {
      active.value = nextValue;
    }
    const nextPos = start + char.length;
    active.setSelectionRange(nextPos, nextPos);
    active.dispatchEvent(new Event("input", { bubbles: true }));
    active.focus();
    return;
  }

  if (view) {
    const tr = view.state.tr.insertText(char).scrollIntoView();
    view.dispatch(tr);
    view.focus();
  }
}

export function TeiSpecialCharKeyboard({
  view,
  onClose,
}: TeiSpecialCharKeyboardProps) {
  const containerRef = useRef<HTMLElement | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);

  const [store, setStore] = useState<SpecialCharStore>(() =>
    loadSpecialCharStore()
  );
  const [filterQuery, setFilterQuery] = useState("");
  const [isCustomizing, setIsCustomizing] = useState(false);
  const [isBuilderOpen, setIsBuilderOpen] = useState(false);
  const [hoveredKey, setHoveredKey] = useState<SpecialCharKey | null>(null);

  // Add-key form state
  const [newCharInput, setNewCharInput] = useState("");
  const [newCharName, setNewCharName] = useState("");
  const [splitMultiChars, setSplitMultiChars] = useState(false);

  // New / Rename set inline form state
  const [showNewSetForm, setShowNewSetForm] = useState(false);
  const [newSetName, setNewSetName] = useState("");
  const [newSetDir, setNewSetDir] = useState<PaletteDirection>("ltr");
  const [isRenamingSet, setIsRenamingSet] = useState(false);
  const [renameSetName, setRenameSetName] = useState("");

  const [statusMessage, setStatusMessage] = useState<{
    text: string;
    isError?: boolean;
  } | null>(null);

  useEffect(() => {
    saveSpecialCharStore(store);
  }, [store]);

  const activePalette = useMemo<SpecialCharPalette>(() => {
    return (
      store.palettes.find((p) => p.id === store.activePaletteId) ??
      store.palettes[0]
    );
  }, [store]);

  const customPalettes = useMemo(
    () => store.palettes.filter((p) => !p.builtIn),
    [store.palettes]
  );
  const builtInPalettes = useMemo(
    () => store.palettes.filter((p) => p.builtIn),
    [store.palettes]
  );

  const filteredKeys = useMemo(() => {
    const q = filterQuery.trim().toLowerCase();
    if (!q) return activePalette.keys;
    return activePalette.keys.filter((key) => {
      const cp = formatCodepoints(key.char).toLowerCase();
      return (
        key.char.toLowerCase().includes(q) ||
        key.name.toLowerCase().includes(q) ||
        cp.includes(q)
      );
    });
  }, [activePalette, filterQuery]);

  const parsedPreviewChar = useMemo(
    () => parseSpecialCharInput(newCharInput),
    [newCharInput]
  );

  const handleInsertKey = (entry: SpecialCharKey) => {
    insertIntoActiveControlOrEditor(entry.char, view, containerRef.current);
    setStore((prev) => ({
      ...prev,
      recentChars: recordRecentChar(prev.recentChars, entry),
    }));
  };

  const updateActivePaletteKeys = (
    updater: (keys: SpecialCharKey[]) => SpecialCharKey[]
  ) => {
    setStore((prev) => ({
      ...prev,
      palettes: prev.palettes.map((p) =>
        p.id === activePalette.id ? { ...p, keys: updater(p.keys) } : p
      ),
    }));
  };

  const handleAddKey = (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMessage(null);
    const parsed = parseSpecialCharInput(newCharInput);
    if (!parsed) {
      setStatusMessage({
        text: "Enter a character, short sequence, or Unicode codepoint (e.g. U+017F).",
        isError: true,
      });
      return;
    }

    const customLabel = newCharName.trim();
    let entriesToAdd: SpecialCharKey[];

    if (splitMultiChars) {
      const chars = Array.from(parsed).filter((ch) => !/\s/.test(ch));
      if (chars.length === 0) {
        setStatusMessage({
          text: "No non-whitespace characters found to split.",
          isError: true,
        });
        return;
      }
      entriesToAdd = chars.map((ch) => ({
        id: createKeyId("char"),
        char: ch,
        name: formatCodepoints(ch),
      }));
    } else {
      entriesToAdd = [
        {
          id: createKeyId("char"),
          char: parsed,
          name: customLabel || formatCodepoints(parsed),
        },
      ];
    }

    updateActivePaletteKeys((keys) => {
      const existingSet = new Set(keys.map((k) => k.char));
      const uniqueNew = entriesToAdd.filter((k) => !existingSet.has(k.char));
      return [...keys, ...uniqueNew];
    });

    setNewCharInput("");
    setNewCharName("");
    setStatusMessage({
      text:
        entriesToAdd.length === 1
          ? `Added ${formatKeycapGlyph(entriesToAdd[0].char)} (${formatCodepoints(entriesToAdd[0].char)}) to ${activePalette.name}`
          : `Added ${entriesToAdd.length} character keys to ${activePalette.name}`,
    });
  };

  const handleMoveKey = (keyId: string, delta: -1 | 1) => {
    updateActivePaletteKeys((keys) => {
      const idx = keys.findIndex((k) => k.id === keyId);
      if (idx < 0) return keys;
      const target = idx + delta;
      if (target < 0 || target >= keys.length) return keys;
      const next = [...keys];
      const [moved] = next.splice(idx, 1);
      next.splice(target, 0, moved);
      return next;
    });
  };

  const handleRemoveKey = (keyId: string) => {
    updateActivePaletteKeys((keys) => keys.filter((k) => k.id !== keyId));
  };

  const handleCreateSet = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newSetName.trim();
    if (!trimmed) return;
    const created: SpecialCharPalette = {
      id: createKeyId("set"),
      name: trimmed,
      builtIn: false,
      dir: newSetDir,
      keys: [],
    };
    setStore((prev) => ({
      ...prev,
      palettes: [...prev.palettes, created],
      activePaletteId: created.id,
    }));
    setNewSetName("");
    setNewSetDir("ltr");
    setShowNewSetForm(false);
    setStatusMessage({
      text: `Created custom ${newSetDir.toUpperCase()} set "${trimmed}"`,
    });
  };

  const handleToggleSetDirection = () => {
    const nextDir: PaletteDirection =
      activePalette.dir === "rtl" ? "ltr" : "rtl";
    setStore((prev) => ({
      ...prev,
      palettes: prev.palettes.map((p) =>
        p.id === activePalette.id ? { ...p, dir: nextDir } : p
      ),
    }));
    setStatusMessage({
      text: `Set "${activePalette.name}" direction to ${nextDir.toUpperCase()}`,
    });
  };

  const handleRenameSet = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = renameSetName.trim();
    if (!trimmed) return;
    setStore((prev) => ({
      ...prev,
      palettes: prev.palettes.map((p) =>
        p.id === activePalette.id ? { ...p, name: trimmed } : p
      ),
    }));
    setIsRenamingSet(false);
    setStatusMessage({ text: `Renamed set to "${trimmed}"` });
  };

  const handleResetBuiltIn = async () => {
    const factory = getBuiltInPaletteById(activePalette.id);
    if (!factory) return;
    if (
      !(await confirmAction(
        `Reset "${activePalette.name}" back to its default character keys?`,
        "Reset Character Set"
      ))
    ) {
      return;
    }
    setStore((prev) => ({
      ...prev,
      palettes: prev.palettes.map((p) =>
        p.id === activePalette.id ? factory : p
      ),
    }));
    setStatusMessage({ text: `Reset "${factory.name}" to defaults` });
  };

  const handleDeleteCustomSet = async (
    targetPalette: SpecialCharPalette = activePalette
  ) => {
    if (targetPalette.builtIn || store.palettes.length <= 1) return;
    if (
      !(await confirmAction(
        `Delete custom keyboard "${targetPalette.name}"?`,
        "Delete Custom Keyboard"
      ))
    ) {
      return;
    }
    setStore((prev) => {
      const remaining = prev.palettes.filter((p) => p.id !== targetPalette.id);
      const nextActiveId =
        prev.activePaletteId === targetPalette.id
          ? remaining[0].id
          : prev.activePaletteId;
      return {
        ...prev,
        palettes: remaining,
        activePaletteId: nextActiveId,
      };
    });
    setIsRenamingSet(false);
    setStatusMessage({ text: `Deleted custom keyboard "${targetPalette.name}"` });
  };

  const handleExportJson = async () => {
    try {
      const payload = serializePaletteToJson(activePalette);
      const slug = activePalette.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "");
      const savedName = await saveExportFile({
        content: payload,
        suggestedName: `${slug || "special-chars"}.json`,
        mimeType: "application/json;charset=utf-8",
        filterName: "TeiPress / eScriptorium Keyboard JSON",
        extension: "json",
      });
      if (savedName) {
        setStatusMessage({
          text: `Exported "${activePalette.name}" (eScriptorium-compatible) to ${savedName}`,
        });
      }
    } catch (err) {
      setStatusMessage({
        text: err instanceof Error ? err.message : "Failed to export character set.",
        isError: true,
      });
    }
  };

  const handleExportAllCustomJson = async () => {
    if (customPalettes.length === 0) return;
    try {
      const payload =
        customPalettes.length === 1
          ? serializePaletteToJson(customPalettes[0])
          : serializeCustomPalettesBundleToJson(customPalettes);
      const savedName = await saveExportFile({
        content: payload,
        suggestedName: "teipress-custom-keyboards.json",
        mimeType: "application/json;charset=utf-8",
        filterName: "TeiPress / eScriptorium Keyboards JSON",
        extension: "json",
      });
      if (savedName) {
        setStatusMessage({
          text: `Exported ${customPalettes.length} custom keyboard${
            customPalettes.length === 1 ? "" : "s"
          } (eScriptorium-compatible) to ${savedName}`,
        });
      }
    } catch (err) {
      setStatusMessage({
        text:
          err instanceof Error
            ? err.message
            : "Failed to export custom keyboards.",
        isError: true,
      });
    }
  };

  const handleImportJsonFile = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const text = await file.text();
      const importedSets = parseImportedPalettesJson(text);
      setStore((prev) => ({
        ...prev,
        palettes: [...prev.palettes, ...importedSets],
        activePaletteId: importedSets[0].id,
      }));
      setStatusMessage({
        text: `Imported ${importedSets.length} character set${importedSets.length === 1 ? "" : "s"} from ${file.name}`,
      });
    } catch (err) {
      setStatusMessage({
        text:
          err instanceof Error
            ? err.message
            : "Failed to import character set JSON.",
        isError: true,
      });
    }
  };

  const readoutKey = hoveredKey;

  return (
    <section
      ref={containerRef}
      className="tei-char-keyboard"
      aria-label="Special-Character Virtual Keyboard"
    >
      <div className="tei-char-kb-header">
        <div className="tei-char-kb-title-group">
          <span className="tei-char-kb-title">Special Characters</span>
          <select
            className="tei-schema-select tei-char-kb-select"
            aria-label="Character set"
            value={activePalette.id}
            onChange={(e) => {
              if (e.target.value === BUILD_CUSTOM_SENTINEL) {
                setIsBuilderOpen(true);
                return;
              }
              setStore((prev) => ({ ...prev, activePaletteId: e.target.value }));
              setFilterQuery("");
              setIsRenamingSet(false);
              setStatusMessage(null);
            }}
          >
            {customPalettes.length > 0 && (
              <optgroup label="Custom Keyboards">
                {customPalettes.map((palette) => (
                  <option key={palette.id} value={palette.id}>
                    {palette.name} ({palette.keys.length})
                  </option>
                ))}
              </optgroup>
            )}
            <optgroup label="Built-in Presets">
              {builtInPalettes.map((palette) => (
                <option key={palette.id} value={palette.id}>
                  {palette.name} ({palette.keys.length})
                </option>
              ))}
            </optgroup>
            <option value={BUILD_CUSTOM_SENTINEL}>
              + Build Custom Keyboard…
            </option>
          </select>
          {activePalette.dir === "rtl" && (
            <span
              className="tei-char-kb-dir-badge"
              title="Right-to-Left script layout"
            >
              RTL
            </span>
          )}
          <input
            type="search"
            className="tei-char-kb-filter"
            value={filterQuery}
            onChange={(e) => setFilterQuery(e.target.value)}
            placeholder="Filter glyph, name, or U+…"
            aria-label="Filter special characters"
          />
        </div>

        <div className="tei-char-kb-actions">
          {readoutKey && (
            <span className="tei-char-kb-readout" aria-live="polite">
              <code>{formatCodepoints(readoutKey.char)}</code> · {readoutKey.name}
            </span>
          )}
          <button
            type="button"
            className="tei-file-btn"
            onClick={() => setIsBuilderOpen(true)}
            title="Open Custom Keyboard Builder (Unicode blocks, text extraction, preset cloning, or JSON import)"
          >
            + Build Custom
          </button>
          {!activePalette.builtIn && (
            <button
              type="button"
              className="tei-inspector-remove"
              onClick={() => void handleDeleteCustomSet(activePalette)}
              title={`Delete custom keyboard "${activePalette.name}"`}
            >
              Delete
            </button>
          )}
          <button
            type="button"
            className={`tei-file-btn ${isCustomizing ? "tei-file-btn-primary" : ""}`}
            aria-pressed={isCustomizing}
            onClick={() => {
              setIsCustomizing((prev) => !prev);
              setShowNewSetForm(false);
              setIsRenamingSet(false);
              setStatusMessage(null);
            }}
          >
            {isCustomizing ? "Done" : "Customize"}
          </button>
          <button
            type="button"
            className="tei-outline-close"
            onClick={onClose}
            title="Close Special-Character Keyboard (Ctrl/Cmd+.)"
            aria-label="Close Special-Character Keyboard"
          >
            ×
          </button>
        </div>
      </div>

      {/* Recently inserted quick strip */}
      {store.recentChars.length > 0 && !filterQuery.trim() && (
        <div className="tei-char-kb-recent">
          <span className="tei-char-kb-recent-label">Recent</span>
          <div className="tei-char-kb-recent-keys">
            {store.recentChars.map((entry) => (
              <button
                key={`recent-${entry.char}`}
                type="button"
                className={`tei-char-key is-recent ${isCombiningGlyph(entry.char) ? "is-combining" : ""}`}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => handleInsertKey(entry)}
                onMouseEnter={() => setHoveredKey(entry)}
                onMouseLeave={() => setHoveredKey(null)}
                onFocus={() => setHoveredKey(entry)}
                title={`${entry.name} (${formatCodepoints(entry.char)}) — click to insert`}
              >
                {formatKeycapGlyph(entry.char)}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="tei-char-kb-clear-recent"
            onClick={() => setStore((prev) => ({ ...prev, recentChars: [] }))}
            title="Clear recent characters"
          >
            Clear
          </button>
        </div>
      )}

      {/* Keycap Grid */}
      {filteredKeys.length > 0 ? (
        <div
          className={`tei-char-kb-grid ${activePalette.dir === "rtl" ? "is-rtl" : ""}`}
          dir={activePalette.dir === "rtl" ? "rtl" : "ltr"}
          role="group"
          aria-label={activePalette.name}
        >
          {filteredKeys.map((entry, idx) => (
            <div
              key={entry.id}
              className={`tei-char-key-wrap ${isCustomizing ? "is-customizing" : ""}`}
            >
              <button
                type="button"
                className={`tei-char-key ${isCombiningGlyph(entry.char) ? "is-combining" : ""}`}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => handleInsertKey(entry)}
                onMouseEnter={() => setHoveredKey(entry)}
                onMouseLeave={() => setHoveredKey(null)}
                onFocus={() => setHoveredKey(entry)}
                title={`${entry.name} (${formatCodepoints(entry.char)}) — click to insert`}
              >
                {formatKeycapGlyph(entry.char)}
              </button>
              {isCustomizing && !filterQuery.trim() && (
                <div className="tei-char-key-edit-bar" dir="ltr">
                  <button
                    type="button"
                    className="tei-char-key-micro"
                    disabled={
                      activePalette.dir === "rtl"
                        ? idx === filteredKeys.length - 1
                        : idx === 0
                    }
                    onClick={() =>
                      handleMoveKey(
                        entry.id,
                        activePalette.dir === "rtl" ? 1 : -1
                      )
                    }
                    title="Move left"
                    aria-label={`Move ${entry.name} left`}
                  >
                    ←
                  </button>
                  <button
                    type="button"
                    className="tei-char-key-micro"
                    disabled={
                      activePalette.dir === "rtl"
                        ? idx === 0
                        : idx === filteredKeys.length - 1
                    }
                    onClick={() =>
                      handleMoveKey(
                        entry.id,
                        activePalette.dir === "rtl" ? -1 : 1
                      )
                    }
                    title="Move right"
                    aria-label={`Move ${entry.name} right`}
                  >
                    →
                  </button>
                  <button
                    type="button"
                    className="tei-char-key-micro is-danger"
                    onClick={() => handleRemoveKey(entry.id)}
                    title={`Remove ${entry.name}`}
                    aria-label={`Remove ${entry.name}`}
                  >
                    ×
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      ) : (
        <div className="tei-char-kb-empty">
          {filterQuery.trim()
            ? `No characters in "${activePalette.name}" match "${filterQuery.trim()}".`
            : `No characters in "${activePalette.name}" yet. Click Customize to add glyphs or Unicode codepoints.`}
        </div>
      )}

      {/* Customization Drawer */}
      {isCustomizing && (
        <div className="tei-char-kb-customizer">
          <form className="tei-char-kb-add-form" onSubmit={handleAddKey}>
            <label className="tei-char-kb-field">
              <span>Glyph or Codepoint</span>
              <input
                type="text"
                className="tei-inspector-input"
                value={newCharInput}
                onChange={(e) => setNewCharInput(e.target.value)}
                placeholder="e.g. ſ, ⁊, or U+017F"
              />
            </label>
            <label className="tei-char-kb-field tei-char-kb-field-name">
              <span>Label (optional)</span>
              <input
                type="text"
                className="tei-inspector-input"
                value={newCharName}
                onChange={(e) => setNewCharName(e.target.value)}
                placeholder="e.g. Long s"
                disabled={splitMultiChars}
              />
            </label>
            <label className="tei-char-kb-checkbox">
              <input
                type="checkbox"
                checked={splitMultiChars}
                onChange={(e) => setSplitMultiChars(e.target.checked)}
              />
              <span>Split pasted chars</span>
            </label>
            {parsedPreviewChar && !splitMultiChars && (
              <span
                className="tei-char-kb-preview-badge"
                title={formatCodepoints(parsedPreviewChar)}
              >
                <strong>{formatKeycapGlyph(parsedPreviewChar)}</strong>
                <code>{formatCodepoints(parsedPreviewChar)}</code>
              </span>
            )}
            <button
              type="submit"
              className="tei-file-btn tei-file-btn-primary"
              disabled={!parsedPreviewChar}
            >
              + Add Key
            </button>
          </form>

          <div className="tei-char-kb-set-bar">
            {!showNewSetForm ? (
              <button
                type="button"
                className="tei-file-btn"
                onClick={() => {
                  setShowNewSetForm(true);
                  setIsRenamingSet(false);
                }}
              >
                + New Set
              </button>
            ) : (
              <form className="tei-char-kb-inline-form" onSubmit={handleCreateSet}>
                <input
                  type="text"
                  className="tei-inspector-input"
                  value={newSetName}
                  onChange={(e) => setNewSetName(e.target.value)}
                  placeholder="New set name (e.g. Syriac MS)"
                  autoFocus
                />
                <select
                  className="tei-schema-select"
                  aria-label="New set direction"
                  value={newSetDir}
                  onChange={(e) =>
                    setNewSetDir(e.target.value as PaletteDirection)
                  }
                >
                  <option value="ltr">LTR</option>
                  <option value="rtl">RTL</option>
                </select>
                <button
                  type="submit"
                  className="tei-file-btn tei-file-btn-primary"
                  disabled={!newSetName.trim()}
                >
                  Create
                </button>
                <button
                  type="button"
                  className="tei-file-btn"
                  onClick={() => {
                    setShowNewSetForm(false);
                    setNewSetName("");
                    setNewSetDir("ltr");
                  }}
                >
                  Cancel
                </button>
              </form>
            )}

            <button
              type="button"
              className="tei-file-btn"
              onClick={handleToggleSetDirection}
              title="Toggle Left-to-Right / Right-to-Left key order for this set"
            >
              Direction: {(activePalette.dir ?? "ltr").toUpperCase()}
            </button>

            {!activePalette.builtIn && !isRenamingSet && (
              <button
                type="button"
                className="tei-file-btn"
                onClick={() => {
                  setRenameSetName(activePalette.name);
                  setIsRenamingSet(true);
                  setShowNewSetForm(false);
                }}
              >
                Rename Set
              </button>
            )}

            {isRenamingSet && (
              <form className="tei-char-kb-inline-form" onSubmit={handleRenameSet}>
                <input
                  type="text"
                  className="tei-inspector-input"
                  value={renameSetName}
                  onChange={(e) => setRenameSetName(e.target.value)}
                  autoFocus
                />
                <button
                  type="submit"
                  className="tei-file-btn tei-file-btn-primary"
                  disabled={!renameSetName.trim()}
                >
                  Save Name
                </button>
                <button
                  type="button"
                  className="tei-file-btn"
                  onClick={() => setIsRenamingSet(false)}
                >
                  Cancel
                </button>
              </form>
            )}

            {activePalette.builtIn ? (
              <button
                type="button"
                className="tei-file-btn"
                onClick={() => void handleResetBuiltIn()}
              >
                Reset Defaults
              </button>
            ) : (
              <button
                type="button"
                className="tei-inspector-remove"
                onClick={() => void handleDeleteCustomSet(activePalette)}
              >
                Delete Keyboard
              </button>
            )}

            <span className="tei-char-kb-spacer" />

            <button
              type="button"
              className="tei-file-btn"
              onClick={() => void handleExportJson()}
              title="Export the current keyboard as TeiPress + eScriptorium compatible JSON"
            >
              Export JSON…
            </button>
            <button
              type="button"
              className="tei-file-btn"
              disabled={customPalettes.length === 0}
              onClick={() => void handleExportAllCustomJson()}
              title={
                customPalettes.length > 0
                  ? `Export all ${customPalettes.length} custom keyboard${customPalettes.length === 1 ? "" : "s"} in an eScriptorium-compatible JSON bundle`
                  : "Create at least one custom keyboard to export all custom keyboards"
              }
            >
              Export All Custom ({customPalettes.length})…
            </button>
            <button
              type="button"
              className="tei-file-btn"
              onClick={() => importInputRef.current?.click()}
              title="Import a TeiPress or eScriptorium virtual keyboard JSON file"
            >
              Import JSON…
            </button>
            <input
              ref={importInputRef}
              type="file"
              accept=".json,application/json"
              className="tei-sr-only"
              onChange={(e) => void handleImportJsonFile(e)}
            />
          </div>

          {customPalettes.length > 0 && (
            <div className="tei-char-kb-custom-list">
              <span className="tei-char-kb-recent-label">Custom Keyboards</span>
              <div className="tei-char-kb-custom-pills">
                {customPalettes.map((palette) => (
                  <span
                    key={palette.id}
                    className={`tei-char-kb-custom-pill ${
                      palette.id === activePalette.id ? "is-active" : ""
                    }`}
                  >
                    <button
                      type="button"
                      className="tei-char-kb-custom-pill-select"
                      onClick={() => {
                        setStore((prev) => ({
                          ...prev,
                          activePaletteId: palette.id,
                        }));
                        setFilterQuery("");
                        setIsRenamingSet(false);
                      }}
                    >
                      {palette.name} ({palette.keys.length})
                    </button>
                    <button
                      type="button"
                      className="tei-char-kb-custom-pill-del"
                      onClick={() => void handleDeleteCustomSet(palette)}
                      title={`Delete "${palette.name}"`}
                      aria-label={`Delete custom keyboard ${palette.name}`}
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            </div>
          )}

          {statusMessage && (
            <div
              className={`tei-char-kb-status ${statusMessage.isError ? "is-error" : ""}`}
              role={statusMessage.isError ? "alert" : "status"}
            >
              {statusMessage.text}
            </div>
          )}
        </div>
      )}

      {isBuilderOpen && (
        <TeiKeyboardBuilderModal
          existingPalettes={store.palettes}
          onCreatePalette={(created) => {
            setStore((prev) => ({
              ...prev,
              palettes: [...prev.palettes, created],
              activePaletteId: created.id,
            }));
            setFilterQuery("");
            setStatusMessage({
              text: `Created custom keyboard "${created.name}" (${created.keys.length} keys)`,
            });
          }}
          onImportPalettes={(importedSets) => {
            setStore((prev) => ({
              ...prev,
              palettes: [...prev.palettes, ...importedSets],
              activePaletteId: importedSets[0].id,
            }));
            setFilterQuery("");
            setStatusMessage({
              text: `Imported ${importedSets.length} custom keyboard${importedSets.length === 1 ? "" : "s"}`,
            });
          }}
          onClose={() => setIsBuilderOpen(false)}
        />
      )}
    </section>
  );
}
