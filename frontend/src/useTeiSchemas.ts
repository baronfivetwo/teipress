import { useCallback, useEffect, useState } from "react";
import { buildApiUrl } from "./tauriBridge";

export interface SchemaInfo {
  id: string;
  name: string;
  fileName: string;
  source: "bundled" | "official" | "custom";
  cached: boolean;
  downloadUrl: string | null;
}

const SCHEMA_STORAGE_KEY = "teipress-schema-id";

const FALLBACK_SCHEMAS: SchemaInfo[] = [
  {
    id: "tei_all",
    name: "TEI All (Built-in)",
    fileName: "tei_all.rng",
    source: "bundled",
    cached: true,
    downloadUrl: null,
  },
];

function loadSavedSchemaId(): string {
  try {
    return window.localStorage.getItem(SCHEMA_STORAGE_KEY) || "tei_all";
  } catch {
    return "tei_all";
  }
}

function saveSchemaId(id: string) {
  try {
    window.localStorage.setItem(SCHEMA_STORAGE_KEY, id);
  } catch {
    // Ignore storage errors
  }
}

async function readErrorMessage(res: Response, fallback: string): Promise<string> {
  try {
    const body = (await res.json()) as { message?: string };
    if (body?.message) return body.message;
  } catch {
    // Ignore non-JSON error body
  }
  return `${fallback} (${res.status})`;
}

export function useTeiSchemas(apiBase = "/api/schemas") {
  const [schemas, setSchemas] = useState<SchemaInfo[]>(FALLBACK_SCHEMAS);
  const [selectedSchemaId, setSelectedSchemaId] = useState<string>(loadSavedSchemaId);
  const [isBusy, setIsBusy] = useState(false);
  const [busyLabel, setBusyLabel] = useState<string | null>(null);
  const [schemaError, setSchemaError] = useState<string | null>(null);
  const [schemaRevision, setSchemaRevision] = useState(0);

  const requestSchemaList = useCallback(async (): Promise<SchemaInfo[]> => {
    const url = await buildApiUrl(apiBase);
    const res = await fetch(url);
    if (!res.ok) {
      throw new Error(`Failed to fetch schemas (${res.status})`);
    }
    const list = (await res.json()) as SchemaInfo[];
    return list.length > 0 ? list : FALLBACK_SCHEMAS;
  }, [apiBase]);

  const fetchSchemas = useCallback(async (): Promise<SchemaInfo[]> => {
    const list = await requestSchemaList();
    setSchemas(list);
    return list;
  }, [requestSchemaList]);

  useEffect(() => {
    let active = true;
    requestSchemaList()
      .then((list) => {
        if (!active) return;
        setSchemas(list);
        setSelectedSchemaId((current) => {
          const exists = list.some((s) => s.id === current);
          const next = exists ? current : "tei_all";
          saveSchemaId(next);
          return next;
        });
      })
      .catch(() => {
        // Keep bundled fallback when validation server is unreachable
      });

    return () => {
      active = false;
    };
  }, [requestSchemaList]);

  const selectSchema = useCallback(
    async (id: string) => {
      setSchemaError(null);
      const target = schemas.find((s) => s.id === id);

      if (target && target.source === "official" && !target.cached) {
        setIsBusy(true);
        setBusyLabel(`Downloading ${target.name} from tei-c.org…`);
        try {
          const url = await buildApiUrl(
            `${apiBase}/official/${encodeURIComponent(id)}`
          );
          const res = await fetch(url, { method: "POST" });
          if (!res.ok) {
            throw new Error(
              await readErrorMessage(res, `Failed to download ${target.name}`)
            );
          }
          await fetchSchemas();
          setSelectedSchemaId(id);
          saveSchemaId(id);
          setSchemaRevision((r) => r + 1);
        } catch (err) {
          setSchemaError(
            err instanceof Error ? err.message : "Failed to load official schema."
          );
        } finally {
          setIsBusy(false);
          setBusyLabel(null);
        }
        return;
      }

      setSelectedSchemaId(id);
      saveSchemaId(id);
    },
    [apiBase, fetchSchemas, schemas]
  );

  const refreshOfficialSchema = useCallback(
    async (id: string) => {
      const target = schemas.find((s) => s.id === id);
      if (!target || target.source !== "official") return;

      setSchemaError(null);
      setIsBusy(true);
      setBusyLabel(`Refreshing ${target.name} from tei-c.org…`);
      try {
        const url = await buildApiUrl(
          `${apiBase}/official/${encodeURIComponent(id)}?refresh=true`
        );
        const res = await fetch(url, { method: "POST" });
        if (!res.ok) {
          throw new Error(
            await readErrorMessage(res, `Failed to refresh ${target.name}`)
          );
        }
        await fetchSchemas();
        setSchemaRevision((r) => r + 1);
      } catch (err) {
        setSchemaError(
          err instanceof Error ? err.message : "Failed to refresh schema."
        );
      } finally {
        setIsBusy(false);
        setBusyLabel(null);
      }
    },
    [apiBase, fetchSchemas, schemas]
  );

  const uploadCustomSchema = useCallback(
    async (file: File) => {
      setSchemaError(null);
      setIsBusy(true);
      setBusyLabel(`Compiling ${file.name}…`);
      try {
        const content = await file.text();
        const url = await buildApiUrl(`${apiBase}/custom`);
        const res = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ fileName: file.name, content }),
        });
        if (!res.ok) {
          throw new Error(
            await readErrorMessage(res, `Failed to load ${file.name}`)
          );
        }
        const created = (await res.json()) as SchemaInfo;
        await fetchSchemas();
        setSelectedSchemaId(created.id);
        saveSchemaId(created.id);
        setSchemaRevision((r) => r + 1);
      } catch (err) {
        setSchemaError(
          err instanceof Error ? err.message : "Failed to upload custom schema."
        );
      } finally {
        setIsBusy(false);
        setBusyLabel(null);
      }
    },
    [apiBase, fetchSchemas]
  );

  const removeSchema = useCallback(
    async (id: string) => {
      setSchemaError(null);
      setIsBusy(true);
      setBusyLabel("Removing schema…");
      try {
        const url = await buildApiUrl(`${apiBase}/${encodeURIComponent(id)}`);
        const res = await fetch(url, {
          method: "DELETE",
        });
        if (!res.ok) {
          throw new Error(await readErrorMessage(res, "Failed to remove schema"));
        }
        await fetchSchemas();
        setSelectedSchemaId("tei_all");
        saveSchemaId("tei_all");
        setSchemaRevision((r) => r + 1);
      } catch (err) {
        setSchemaError(
          err instanceof Error ? err.message : "Failed to remove schema."
        );
      } finally {
        setIsBusy(false);
        setBusyLabel(null);
      }
    },
    [apiBase, fetchSchemas]
  );

  const selectedSchema =
    schemas.find((s) => s.id === selectedSchemaId) ?? FALLBACK_SCHEMAS[0];

  return {
    schemas,
    selectedSchemaId,
    selectedSchema,
    isBusy,
    busyLabel,
    schemaError,
    schemaRevision,
    selectSchema,
    refreshOfficialSchema,
    uploadCustomSchema,
    removeSchema,
  };
}
