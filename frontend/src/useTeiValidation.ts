import { useEffect, useState } from "react";
import { buildApiUrl } from "./tauriBridge";

export interface ValidationIssue {
  line: number;
  column: number;
  message: string;
  severity: "error" | "warning";
  /** Optional element tag name (e.g., "persName", "div") returned by Jing */
  elementName?: string;
}

interface ValidationResponse {
  valid: boolean;
  issues: ValidationIssue[];
}

export function useTeiValidation(
  xml: string,
  schemaId = "tei_all",
  refreshKey = 0,
  endpoint = "/api/validate",
  delayMs = 500
) {
  const [issues, setIssues] = useState<ValidationIssue[]>([]);
  const [isValidating, setIsValidating] = useState(false);

  const isEmpty = !xml.trim();

  useEffect(() => {
    if (isEmpty) {
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setIsValidating(true);
      try {
        const url = await buildApiUrl(endpoint);
        const res = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ xml, schemaId }),
          signal: controller.signal,
        });

        if (!res.ok) {
          let detail = `Validation request failed (${res.status})`;
          try {
            const errBody = (await res.json()) as { message?: string };
            if (errBody?.message) detail = errBody.message;
          } catch {
            // Keep HTTP status fallback
          }
          throw new Error(detail);
        }

        const data: ValidationResponse = await res.json();
        setIssues(data.issues ?? []);
      } catch (err) {
        if ((err as Error).name !== "AbortError") {
          setIssues([
            {
              line: 1,
              column: 1,
              message:
                err instanceof Error && err.message
                  ? err.message
                  : "Unable to reach TEI validation service.",
              severity: "warning",
            },
          ]);
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsValidating(false);
        }
      }
    }, delayMs);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [xml, schemaId, refreshKey, isEmpty, endpoint, delayMs]);

  const activeIssues = isEmpty ? [] : issues;

  return {
    issues: activeIssues,
    isValid: activeIssues.length === 0,
    isValidating: isEmpty ? false : isValidating,
  };
}
