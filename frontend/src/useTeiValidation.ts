import { useEffect, useState } from "react";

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
  endpoint = "http://localhost:8080/api/validate",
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
        const res = await fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ xml }),
          signal: controller.signal,
        });

        if (!res.ok) {
          throw new Error(`Validation request failed (${res.status})`);
        }

        const data: ValidationResponse = await res.json();
        setIssues(data.issues ?? []);
      } catch (err) {
        if ((err as Error).name !== "AbortError") {
          setIssues([
            {
              line: 1,
              column: 1,
              message: "Unable to reach TEI validation service.",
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
  }, [xml, isEmpty, endpoint, delayMs]);

  const activeIssues = isEmpty ? [] : issues;

  return {
    issues: activeIssues,
    isValid: activeIssues.length === 0,
    isValidating: isEmpty ? false : isValidating,
  };
}
