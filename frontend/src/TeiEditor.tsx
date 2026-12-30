import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { EditorState } from "prosemirror-state";
import { EditorView } from "prosemirror-view";
import { baseKeymap, splitBlock, toggleMark } from "prosemirror-commands";
import { history, redo, undo } from "prosemirror-history";
import { keymap } from "prosemirror-keymap";
import {
  INITIAL_TEI_XML,
  parseTeiXml,
  serializeTeiXml,
  teiSchema,
} from "./TeiSchema";
import { createValidationPlugin, validationPluginKey } from "./validationPlugin";
import { useTeiValidation } from "./useTeiValidation";
import { getSelectionSnapshot, type SelectionSnapshot } from "./selectionUtils";
import { TeiToolbar, type WrapWidth } from "./TeiToolbar";
import { TeiAttributeInspector } from "./TeiAttributeInspector";
import { openTeiFile, saveTeiFile, type TeiFileHandle } from "./fileUtils";

interface TeiEditorProps {
  initialXml?: string;
  onXmlChange?: (xml: string) => void;
}

function createFallbackDoc() {
  return teiSchema.nodeFromJSON({
    type: "doc",
    content: [
      {
        type: "tei_text",
        content: [
          {
            type: "body",
            content: [
              {
                type: "div",
                attrs: { type: "" },
                content: [{ type: "p", content: [] }],
              },
            ],
          },
        ],
      },
    ],
  });
}

export function TeiEditor({
  initialXml = INITIAL_TEI_XML,
  onXmlChange,
}: TeiEditorProps) {
  const viewRef = useRef<EditorView | null>(null);
  const fileHandleRef = useRef<TeiFileHandle | null>(null);
  const onXmlChangeRef = useRef(onXmlChange);
  useEffect(() => {
    onXmlChangeRef.current = onXmlChange;
  }, [onXmlChange]);

  const [loadedSource, setLoadedSource] = useState<{
    xml: string;
    version: number;
  } | null>(null);
  const activeSourceXml = loadedSource?.xml ?? initialXml;
  const docVersion = loadedSource?.version ?? 0;

  const { initialDoc, parseError } = useMemo(() => {
    try {
      return { initialDoc: parseTeiXml(activeSourceXml), parseError: null };
    } catch (err) {
      return {
        initialDoc: createFallbackDoc(),
        parseError:
          err instanceof Error ? err.message : "Failed to parse TEI XML.",
      };
    }
    // docVersion ensures reopening a file with identical contents still resets editor state
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSourceXml, docVersion]);

  const [editorView, setEditorView] = useState<EditorView | null>(null);
  const [xmlOutput, setXmlOutput] = useState(() => serializeTeiXml(initialDoc));
  const [lastSavedXml, setLastSavedXml] = useState(() =>
    serializeTeiXml(initialDoc)
  );
  const [fileName, setFileName] = useState("untitled.tei.xml");
  const [fileStatus, setFileStatus] = useState<{
    message: string;
    isError?: boolean;
  } | null>(null);
  const [snapshot, setSnapshot] = useState<SelectionSnapshot | null>(null);
  const [wrapWidth, setWrapWidth] = useState<WrapWidth>("120");

  const isDirty = xmlOutput !== lastSavedXml;
  const { issues, isValid, isValidating } = useTeiValidation(xmlOutput);

  const handleSave = useCallback(
    async (forceSaveAs = false) => {
      try {
        const result = await saveTeiFile({
          xml: xmlOutput,
          fileName,
          existingHandle: fileHandleRef.current,
          forceSaveAs,
        });

        if (result.cancelled) return;

        fileHandleRef.current = result.handle;
        setFileName(result.fileName);
        setLastSavedXml(xmlOutput);
        const time = new Date().toLocaleTimeString([], {
          hour: "numeric",
          minute: "2-digit",
        });
        setFileStatus({ message: `Saved ${result.fileName} at ${time}` });
      } catch (err) {
        setFileStatus({
          message:
            err instanceof Error ? err.message : "Failed to save TEI XML file.",
          isError: true,
        });
      }
    },
    [xmlOutput, fileName]
  );

  const handleOpen = useCallback(async () => {
    if (
      isDirty &&
      !window.confirm(
        "You have unsaved changes. Discard them and open another TEI XML file?"
      )
    ) {
      return;
    }

    try {
      const result = await openTeiFile();
      if (result.cancelled) return;

      // Validate that the XML parses cleanly before replacing current editor state
      const parsed = parseTeiXml(result.xml);
      const serialized = serializeTeiXml(parsed);

      fileHandleRef.current = result.handle;
      setFileName(result.fileName);
      setLoadedSource((prev) => ({
        xml: result.xml,
        version: (prev?.version ?? 0) + 1,
      }));
      setXmlOutput(serialized);
      setLastSavedXml(serialized);
      setFileStatus({ message: `Opened ${result.fileName}` });
    } catch (err) {
      setFileStatus({
        message:
          err instanceof Error ? err.message : "Failed to open TEI XML file.",
        isError: true,
      });
    }
  }, [isDirty]);

  const handleClose = useCallback(() => {
    if (
      isDirty &&
      !window.confirm(
        "You have unsaved changes. Discard them and close the current document?"
      )
    ) {
      return;
    }

    const blankDoc = parseTeiXml(INITIAL_TEI_XML);
    const blankSerialized = serializeTeiXml(blankDoc);

    fileHandleRef.current = null;
    setFileName("untitled.tei.xml");
    setLoadedSource((prev) => ({
      xml: INITIAL_TEI_XML,
      version: (prev?.version ?? 0) + 1,
    }));
    setXmlOutput(blankSerialized);
    setLastSavedXml(blankSerialized);
    setFileStatus({ message: "Closed document" });
    onXmlChangeRef.current?.(blankSerialized);
  }, [isDirty]);

  // Standard word-processor keyboard shortcuts: Ctrl/Cmd+S, Ctrl/Cmd+Shift+S, Ctrl/Cmd+O
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey)) return;
      const key = e.key.toLowerCase();

      if (key === "s") {
        e.preventDefault();
        void handleSave(e.shiftKey);
      } else if (key === "o") {
        e.preventDefault();
        void handleOpen();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleSave, handleOpen]);

  // Warn before leaving page if there are unsaved changes
  useEffect(() => {
    if (!isDirty) return;

    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };

    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [isDirty]);

  const editorHostRef = useCallback(
    (host: HTMLDivElement | null) => {
      if (!host) return;

      const state = EditorState.create({
        schema: teiSchema,
        doc: initialDoc,
        plugins: [
          history(),
          keymap({
            "Mod-z": undo,
            "Mod-y": redo,
            "Mod-Shift-z": redo,
            "Mod-i": toggleMark(teiSchema.marks.hi, { rend: "italic" }),
            "Mod-b": toggleMark(teiSchema.marks.hi, { rend: "bold" }),
            "Shift-Enter": (editorState, dispatch) => {
              const { $from } = editorState.selection;
              if (
                !$from.parent.isTextblock ||
                !$from.parent.canReplaceWith(
                  $from.index(),
                  $from.index(),
                  teiSchema.nodes.lb
                )
              ) {
                return false;
              }
              dispatch?.(
                editorState.tr
                  .replaceSelectionWith(teiSchema.nodes.lb.create())
                  .scrollIntoView()
              );
              return true;
            },
            Enter: splitBlock,
          }),
          keymap(baseKeymap),
          createValidationPlugin(),
        ],
      });

      const view = new EditorView(host, {
        state,
        dispatchTransaction(tr) {
          const nextState = view.state.apply(tr);
          view.updateState(nextState);
          setSnapshot(getSelectionSnapshot(nextState));

          if (tr.docChanged) {
            const serialized = serializeTeiXml(nextState.doc);
            setXmlOutput(serialized);
            onXmlChangeRef.current?.(serialized);
          }
        },
      });

      viewRef.current = view;
      setEditorView(view);
      setSnapshot(getSelectionSnapshot(state));
      setXmlOutput(serializeTeiXml(state.doc));

      return () => {
        view.destroy();
        viewRef.current = null;
        setEditorView(null);
        setSnapshot(null);
      };
    },
    [initialDoc]
  );

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch(view.state.tr.setMeta(validationPluginKey, issues));
  }, [issues]);

  const errorMessage =
    parseError ?? (fileStatus?.isError ? fileStatus.message : null);
  const wrapClass =
    wrapWidth === "off" ? "" : `tei-wrap-${wrapWidth}`;

  return (
    <div className="tei-editor-shell">
      {/* Contextual TEI Toolbar + File Bar */}
      <TeiToolbar
        view={editorView}
        snapshot={snapshot}
        wrapWidth={wrapWidth}
        onWrapWidthChange={setWrapWidth}
        fileName={fileName}
        isDirty={isDirty}
        fileStatusMessage={
          fileStatus && !fileStatus.isError ? fileStatus.message : null
        }
        onOpen={() => void handleOpen()}
        onSave={() => void handleSave(false)}
        onSaveAs={() => void handleSave(true)}
        onClose={handleClose}
      />

      {/* Validation Status Bar */}
      <div
        className={`tei-validation-bar ${
          isValidating ? "is-validating" : isValid ? "is-valid" : "is-invalid"
        }`}
      >
        {isValidating
          ? "Validating against TEI schema..."
          : isValid
            ? "Valid TEI XML"
            : `${issues.length} schema issue(s) found: ${issues.map((i) => i.message).join("; ")}`}
      </div>

      {errorMessage && (
        <div role="alert" className="tei-error-banner">
          {errorMessage}
        </div>
      )}

      {/* Main Workspace: Editor Canvas + Attribute Inspector */}
      <div className="tei-workspace-grid">
        <div
          ref={editorHostRef}
          className={`tei-editor-canvas ${wrapClass}`}
        />
        <TeiAttributeInspector view={editorView} snapshot={snapshot} />
      </div>

      {/* Serialized XML Preview */}
      <div>
        <div className="tei-xml-header">Serialized TEI XML</div>
        <pre className={`tei-xml-preview ${wrapClass}`}>
          <code>{xmlOutput}</code>
        </pre>
      </div>
    </div>
  );
}
