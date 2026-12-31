import { useRef } from "react";
import type { SchemaInfo } from "./useTeiSchemas";

interface TeiSchemaBarProps {
  schemas: SchemaInfo[];
  selectedSchema: SchemaInfo;
  isBusy: boolean;
  busyLabel: string | null;
  onSelectSchema: (id: string) => void;
  onRefreshOfficial: (id: string) => void;
  onUploadCustom: (file: File) => void;
  onRemoveSchema: (id: string) => void;
}

export function TeiSchemaBar({
  schemas,
  selectedSchema,
  isBusy,
  busyLabel,
  onSelectSchema,
  onRefreshOfficial,
  onUploadCustom,
  onRemoveSchema,
}: TeiSchemaBarProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const bundledSchemas = schemas.filter((s) => s.source === "bundled");
  const officialSchemas = schemas.filter((s) => s.source === "official");
  const customSchemas = schemas.filter((s) => s.source === "custom");

  return (
    <div className="tei-schema-controls">
      <label className="tei-schema-picker-label">
        <span>Schema</span>
        <select
          className="tei-schema-select"
          aria-label="Active TEI RelaxNG schema"
          value={selectedSchema.id}
          disabled={isBusy}
          onChange={(e) => onSelectSchema(e.target.value)}
        >
          <optgroup label="Built-in (Offline)">
            {bundledSchemas.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </optgroup>

          {officialSchemas.length > 0 && (
            <optgroup label="Official TEI (tei-c.org)">
              {officialSchemas.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} {s.cached ? "(cached)" : "(download)"}
                </option>
              ))}
            </optgroup>
          )}

          {customSchemas.length > 0 && (
            <optgroup label="Custom Schemas">
              {customSchemas.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.fileName})
                </option>
              ))}
            </optgroup>
          )}
        </select>
      </label>

      <input
        ref={fileInputRef}
        type="file"
        accept=".rng,.rnc"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) {
            onUploadCustom(file);
          }
          e.target.value = "";
        }}
      />

      <button
        type="button"
        className="tei-file-btn"
        disabled={isBusy}
        onClick={() => fileInputRef.current?.click()}
        title="Load a local RelaxNG (.rng or .rnc) schema file"
      >
        Load .rng…
      </button>

      {selectedSchema.source === "official" && (
        <button
          type="button"
          className="tei-file-btn"
          disabled={isBusy}
          onClick={() => onRefreshOfficial(selectedSchema.id)}
          title={`Re-download latest ${selectedSchema.fileName} from tei-c.org`}
        >
          Refresh
        </button>
      )}

      {selectedSchema.source === "custom" && (
        <button
          type="button"
          className="tei-inspector-remove"
          disabled={isBusy}
          onClick={() => onRemoveSchema(selectedSchema.id)}
          title={`Remove custom schema ${selectedSchema.fileName}`}
        >
          Remove
        </button>
      )}

      {isBusy && busyLabel && (
        <span className="tei-schema-busy" role="status">
          ◌ {busyLabel}
        </span>
      )}
    </div>
  );
}
