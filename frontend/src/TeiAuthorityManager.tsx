import { useMemo, useState } from "react";
import { confirmAction } from "./tauriBridge";
import {
  AUTHORITY_KIND_MAP,
  generateUniqueXmlId,
  getAllAuthorityIds,
  getEntriesByKind,
  isValidXmlId,
  type AuthorityCollection,
  type AuthorityEntry,
  type AuthorityKind,
} from "./teiAuthorityUtils";

interface TeiAuthorityManagerProps {
  authorities: AuthorityCollection;
  refCounts: Record<string, number>;
  onUpsertAuthority: (
    entry: AuthorityEntry,
    options?: { previousId?: string; updateManuscriptRefs?: boolean }
  ) => void;
  onDeleteAuthority: (kind: AuthorityKind, id: string) => void;
}

const KINDS: AuthorityKind[] = ["person", "place", "org"];

export function TeiAuthorityManager({
  authorities,
  refCounts,
  onUpsertAuthority,
  onDeleteAuthority,
}: TeiAuthorityManagerProps) {
  const [activeKind, setActiveKind] = useState<AuthorityKind>("person");
  const [filterText, setFilterText] = useState("");

  // New-entry form state
  const [newName, setNewName] = useState("");
  const [newId, setNewId] = useState("");
  const [idManuallyEdited, setIdManuallyEdited] = useState(false);
  const [newNote, setNewNote] = useState("");
  const [formError, setFormError] = useState<string | null>(null);

  // Inline edit state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editId, setEditId] = useState("");
  const [editNote, setEditNote] = useState("");
  const [updateRefsOnRename, setUpdateRefsOnRename] = useState(true);
  const [editError, setEditError] = useState<string | null>(null);

  const cfg = AUTHORITY_KIND_MAP[activeKind];
  const allIds = useMemo(() => getAllAuthorityIds(authorities), [authorities]);
  const entries = getEntriesByKind(authorities, activeKind);

  const filteredEntries = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    if (!q) return entries;
    return entries.filter(
      (e) =>
        e.name.toLowerCase().includes(q) ||
        e.id.toLowerCase().includes(q) ||
        e.note.toLowerCase().includes(q)
    );
  }, [entries, filterText]);

  const handleKindChange = (kind: AuthorityKind) => {
    setActiveKind(kind);
    setEditingId(null);
    setFormError(null);
    setEditError(null);
  };

  const handleNewNameChange = (val: string) => {
    setNewName(val);
    if (!idManuallyEdited) {
      setNewId(val.trim() ? generateUniqueXmlId(val, allIds, activeKind) : "");
    }
    setFormError(null);
  };

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = newName.trim();
    const trimmedId = (
      newId.trim() || generateUniqueXmlId(trimmedName, allIds, activeKind)
    ).replace(/^#+/, "");

    if (!trimmedName) {
      setFormError(`Enter a ${cfg.label.toLowerCase()} name.`);
      return;
    }
    if (!isValidXmlId(trimmedId)) {
      setFormError(
        `Invalid @xml:id "${trimmedId}". Start with a letter or "_" and use only letters, digits, ".", "-", or "_".`
      );
      return;
    }
    if (allIds.has(trimmedId)) {
      setFormError(`@xml:id "${trimmedId}" is already used by another entity.`);
      return;
    }

    onUpsertAuthority({
      kind: activeKind,
      id: trimmedId,
      name: trimmedName,
      note: newNote.trim(),
    });

    setNewName("");
    setNewId("");
    setIdManuallyEdited(false);
    setNewNote("");
    setFormError(null);
  };

  const startEdit = (entry: AuthorityEntry) => {
    setEditingId(entry.id);
    setEditName(entry.name);
    setEditId(entry.id);
    setEditNote(entry.note);
    setUpdateRefsOnRename(true);
    setEditError(null);
  };

  const handleSaveEdit = (originalId: string) => {
    const trimmedName = editName.trim();
    const trimmedId = editId.trim().replace(/^#+/, "");

    if (!trimmedName) {
      setEditError("Name cannot be empty.");
      return;
    }
    if (!isValidXmlId(trimmedId)) {
      setEditError(
        `Invalid @xml:id "${trimmedId}". Start with a letter or "_" and use only letters, digits, ".", "-", or "_".`
      );
      return;
    }
    if (trimmedId !== originalId && allIds.has(trimmedId)) {
      setEditError(`@xml:id "${trimmedId}" is already used by another entity.`);
      return;
    }

    onUpsertAuthority(
      {
        kind: activeKind,
        id: trimmedId,
        name: trimmedName,
        note: editNote.trim(),
      },
      {
        previousId: originalId,
        updateManuscriptRefs: trimmedId !== originalId && updateRefsOnRename,
      }
    );
    setEditingId(null);
    setEditError(null);
  };

  const handleDelete = async (entry: AuthorityEntry) => {
    const refKey = `${cfg.markName}:#${entry.id}`;
    const count = refCounts[refKey] ?? 0;
    if (
      count > 0 &&
      !(await confirmAction(
        `"${entry.name}" (#${entry.id}) is referenced ${count} time(s) in the manuscript. Delete it from <${cfg.listTag}> anyway?`,
        "Delete Entity"
      ))
    ) {
      return;
    }
    onDeleteAuthority(entry.kind, entry.id);
    if (editingId === entry.id) {
      setEditingId(null);
    }
  };

  return (
    <section className="tei-header-editor" aria-label="TEI Entity Authorities">
      <div className="tei-header-editor-top">
        <div>
          <h2 className="tei-header-editor-title">
            Entity Authorities (<code>&lt;profileDesc&gt;</code>)
          </h2>
          <p className="tei-header-editor-subtitle">
            Manage people, places, and organizations stored inside{" "}
            <code>&lt;teiHeader&gt;</code> for <code>@ref</code> autocomplete in
            the Tag Inspector.
          </p>
        </div>

        <input
          type="search"
          className="tei-inspector-input tei-entity-search"
          value={filterText}
          placeholder={`Filter ${cfg.pluralLabel.toLowerCase()}…`}
          aria-label={`Filter ${cfg.pluralLabel.toLowerCase()}`}
          onChange={(e) => setFilterText(e.target.value)}
        />
      </div>

      {/* Category Sub-Tabs */}
      <div
        className="tei-entity-tabs"
        role="tablist"
        aria-label="Authority categories"
      >
        {KINDS.map((kind) => {
          const info = AUTHORITY_KIND_MAP[kind];
          const count = getEntriesByKind(authorities, kind).length;
          return (
            <button
              key={kind}
              type="button"
              role="tab"
              aria-selected={activeKind === kind}
              className={`tei-entity-tab ${activeKind === kind ? "is-active" : ""}`}
              onClick={() => handleKindChange(kind)}
            >
              {info.pluralLabel} <code>&lt;{info.listTag}&gt;</code> ({count})
            </button>
          );
        })}
      </div>

      {/* Add New Entity Form */}
      <form className="tei-header-card" onSubmit={handleCreate}>
        <div className="tei-header-card-heading">
          Add {cfg.label} (<code>&lt;{cfg.itemTag}&gt;</code>)
        </div>
        <div className="tei-entity-form-row">
          <label className="tei-header-field">
            <span className="tei-header-label">
              Canonical Name <code>&lt;{cfg.nameTag}&gt;</code>
            </span>
            <input
              type="text"
              className="tei-inspector-input"
              value={newName}
              placeholder={
                activeKind === "person"
                  ? "e.g. Ishmael"
                  : activeKind === "place"
                    ? "e.g. Nantucket"
                    : "e.g. Pequod Whaling Co."
              }
              onChange={(e) => handleNewNameChange(e.target.value)}
            />
          </label>

          <label className="tei-header-field">
            <span className="tei-header-label">
              ID <code>@xml:id</code>
            </span>
            <input
              type="text"
              className="tei-inspector-input tei-mono-input"
              value={newId}
              placeholder={
                activeKind === "person"
                  ? "ishmael"
                  : activeKind === "place"
                    ? "nantucket"
                    : "pequod-co"
              }
              onChange={(e) => {
                setNewId(e.target.value);
                setIdManuallyEdited(Boolean(e.target.value.trim()));
                setFormError(null);
              }}
            />
          </label>

          <label className="tei-header-field">
            <span className="tei-header-label">
              Note <code>&lt;note&gt;</code> (optional)
            </span>
            <input
              type="text"
              className="tei-inspector-input"
              value={newNote}
              placeholder="Brief identifying note"
              onChange={(e) => setNewNote(e.target.value)}
            />
          </label>

          <div className="tei-entity-form-submit">
            <button type="submit" className="tei-file-btn tei-file-btn-primary">
              + Add {cfg.label}
            </button>
          </div>
        </div>

        {formError && (
          <div role="alert" className="tei-error-banner">
            <span aria-hidden="true">⚠ </span>
            {formError}
          </div>
        )}
      </form>

      {/* Existing Entities List */}
      {filteredEntries.length === 0 ? (
        <div className="tei-header-complex-note">
          {entries.length === 0
            ? `No ${cfg.pluralLabel.toLowerCase()} defined in <${cfg.listTag}> yet. Add one above or use "+ Add to <${cfg.listTag}>" directly from the Tag Inspector while tagging text.`
            : `No ${cfg.pluralLabel.toLowerCase()} match "${filterText}".`}
        </div>
      ) : (
        <ul className="tei-entity-list">
          {filteredEntries.map((entry) => {
            const refKey = `${cfg.markName}:#${entry.id}`;
            const count = refCounts[refKey] ?? 0;
            const isEditing = editingId === entry.id;

            return (
              <li key={entry.id} className="tei-entity-item">
                {isEditing ? (
                  <div className="tei-entity-edit-box">
                    <div className="tei-entity-form-row">
                      <label className="tei-header-field">
                        <span className="tei-header-label">Name</span>
                        <input
                          type="text"
                          className="tei-inspector-input"
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                        />
                      </label>
                      <label className="tei-header-field">
                        <span className="tei-header-label">@xml:id</span>
                        <input
                          type="text"
                          className="tei-inspector-input tei-mono-input"
                          value={editId}
                          onChange={(e) => setEditId(e.target.value)}
                        />
                      </label>
                      <label className="tei-header-field">
                        <span className="tei-header-label">Note</span>
                        <input
                          type="text"
                          className="tei-inspector-input"
                          value={editNote}
                          onChange={(e) => setEditNote(e.target.value)}
                        />
                      </label>
                    </div>

                    {editId.trim() !== entry.id && count > 0 && (
                      <label className="tei-entity-checkbox">
                        <input
                          type="checkbox"
                          checked={updateRefsOnRename}
                          onChange={(e) =>
                            setUpdateRefsOnRename(e.target.checked)
                          }
                        />
                        <span>
                          Update {count} manuscript reference(s) from{" "}
                          <code>#{entry.id}</code> to{" "}
                          <code>#{editId.trim()}</code>
                        </span>
                      </label>
                    )}

                    {editError && (
                      <div role="alert" className="tei-error-banner">
                        <span aria-hidden="true">⚠ </span>
                        {editError}
                      </div>
                    )}

                    <div className="tei-entity-item-actions">
                      <button
                        type="button"
                        className="tei-file-btn tei-file-btn-primary"
                        onClick={() => handleSaveEdit(entry.id)}
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        className="tei-file-btn"
                        onClick={() => setEditingId(null)}
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="tei-entity-row">
                    <div className="tei-entity-main">
                      <div className="tei-entity-heading">
                        <span className="tei-entity-name">{entry.name}</span>
                        <code className="tei-entity-id">#{entry.id}</code>
                        <span className="tei-entity-count">
                          {count} {count === 1 ? "ref" : "refs"}
                        </span>
                      </div>
                      {entry.note && (
                        <div className="tei-entity-note">{entry.note}</div>
                      )}
                    </div>
                    <div className="tei-entity-item-actions">
                      <button
                        type="button"
                        className="tei-file-btn"
                        onClick={() => startEdit(entry)}
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        className="tei-inspector-remove"
                        onClick={() => handleDelete(entry)}
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
