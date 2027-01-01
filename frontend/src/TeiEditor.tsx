import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { EditorState, TextSelection } from "prosemirror-state";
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
import {
  DEFAULT_TEI_HEADER_XML,
  extractTeiHeader,
} from "./teiHeaderUtils";
import {
  AUTHORITY_KIND_MAP,
  deleteAuthorityFromHeader,
  parseAuthoritiesFromHeader,
  upsertAuthorityInHeader,
  type AuthorityEntry,
  type AuthorityKind,
} from "./teiAuthorityUtils";
import { createValidationPlugin, validationPluginKey } from "./validationPlugin";
import { useTeiValidation } from "./useTeiValidation";
import { useTeiSchemas } from "./useTeiSchemas";
import { getSelectionSnapshot, type SelectionSnapshot } from "./selectionUtils";
import { countEntityRefsInDoc, renameEntityRefsInDoc } from "./teiCommands";
import { TeiToolbar, type EditorTab, type WrapWidth } from "./TeiToolbar";
import { TeiAttributeInspector } from "./TeiAttributeInspector";
import { TeiHeaderEditor } from "./TeiHeaderEditor";
import { TeiAuthorityManager } from "./TeiAuthorityManager";
import { TeiSchemaBar } from "./TeiSchemaBar";
import { openTeiFile, saveTeiFile, type TeiFileHandle } from "./fileUtils";

interface TeiEditorProps {
  initialXml?: string;
  onXmlChange?: (xml: string) => void;
  onDirtyChange?: (dirty: boolean) => void;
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
  onDirtyChange,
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

  const { initialDoc, initialHeaderXml, parseError } = useMemo(() => {
    try {
      return {
        initialDoc: parseTeiXml(activeSourceXml),
        initialHeaderXml: extractTeiHeader(activeSourceXml),
        parseError: null,
      };
    } catch (err) {
      return {
        initialDoc: createFallbackDoc(),
        initialHeaderXml: DEFAULT_TEI_HEADER_XML,
        parseError:
          err instanceof Error ? err.message : "Failed to parse TEI XML.",
      };
    }
    // docVersion ensures reopening a file with identical contents still resets editor state
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSourceXml, docVersion]);

  const [headerXml, setHeaderXml] = useState(() => initialHeaderXml);
  const headerXmlRef = useRef(headerXml);
  useEffect(() => {
    headerXmlRef.current = headerXml;
  }, [headerXml]);

  const [editorView, setEditorView] = useState<EditorView | null>(null);
  const [xmlOutput, setXmlOutput] = useState(() =>
    serializeTeiXml(initialDoc, initialHeaderXml)
  );
  const [lastSavedXml, setLastSavedXml] = useState(() =>
    serializeTeiXml(initialDoc, initialHeaderXml)
  );
  const [fileName, setFileName] = useState("untitled.tei.xml");
  const [fileStatus, setFileStatus] = useState<{
    message: string;
    isError?: boolean;
  } | null>(null);
  const [snapshot, setSnapshot] = useState<SelectionSnapshot | null>(null);
  const [entityRefCounts, setEntityRefCounts] = useState<Record<string, number>>(
    () => countEntityRefsInDoc(initialDoc)
  );
  const [wrapWidth, setWrapWidth] = useState<WrapWidth>("120");
  const [showTagLabels, setShowTagLabels] = useState(true);
  const [activeTab, setActiveTab] = useState<EditorTab>("manuscript");

  const authorities = useMemo(
    () => parseAuthoritiesFromHeader(headerXml),
    [headerXml]
  );
  const entityCount =
    authorities.persons.length +
    authorities.places.length +
    authorities.orgs.length;

  const isDirty = xmlOutput !== lastSavedXml;

  useEffect(() => {
    onDirtyChange?.(isDirty);
  }, [isDirty, onDirtyChange]);
  const {
    schemas,
    selectedSchemaId,
    selectedSchema,
    isBusy: isSchemaBusy,
    busyLabel: schemaBusyLabel,
    schemaError,
    schemaRevision,
    selectSchema,
    refreshOfficialSchema,
    uploadCustomSchema,
    removeSchema,
  } = useTeiSchemas();
  const { issues, isValid, isValidating } = useTeiValidation(
    xmlOutput,
    selectedSchemaId,
    schemaRevision
  );

  const handleHeaderXmlChange = useCallback(
    (nextHeaderXml: string) => {
      headerXmlRef.current = nextHeaderXml;
      setHeaderXml(nextHeaderXml);
      const doc = viewRef.current?.state.doc ?? initialDoc;
      const serialized = serializeTeiXml(doc, nextHeaderXml);
      setXmlOutput(serialized);
      onXmlChangeRef.current?.(serialized);
    },
    [initialDoc]
  );

  const handleUpsertAuthority = useCallback(
    (
      entry: AuthorityEntry,
      options?: { previousId?: string; updateManuscriptRefs?: boolean }
    ) => {
      const nextHeader = upsertAuthorityInHeader(
        headerXmlRef.current,
        entry,
        options?.previousId
      );
      handleHeaderXmlChange(nextHeader);

      if (
        options?.previousId &&
        options.updateManuscriptRefs &&
        options.previousId !== entry.id &&
        viewRef.current
      ) {
        const markName = AUTHORITY_KIND_MAP[entry.kind].markName;
        renameEntityRefsInDoc(
          viewRef.current,
          markName,
          options.previousId,
          entry.id
        );
      }
    },
    [handleHeaderXmlChange]
  );

  const handleDeleteAuthority = useCallback(
    (kind: AuthorityKind, id: string) => {
      const nextHeader = deleteAuthorityFromHeader(headerXmlRef.current, kind, id);
      handleHeaderXmlChange(nextHeader);
    },
    [handleHeaderXmlChange]
  );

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

      // Validate that both <text> and <teiHeader> parse cleanly before replacing current editor state
      const parsed = parseTeiXml(result.xml);
      const parsedHeader = extractTeiHeader(result.xml);
      const serialized = serializeTeiXml(parsed, parsedHeader);

      fileHandleRef.current = result.handle;
      headerXmlRef.current = parsedHeader;
      setHeaderXml(parsedHeader);
      setFileName(result.fileName);
      setLoadedSource((prev) => ({
        xml: result.xml,
        version: (prev?.version ?? 0) + 1,
      }));
      setXmlOutput(serialized);
      setLastSavedXml(serialized);
      setFileStatus({ message: `Opened ${result.fileName}` });
      onXmlChangeRef.current?.(serialized);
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
    const blankSerialized = serializeTeiXml(blankDoc, DEFAULT_TEI_HEADER_XML);

    fileHandleRef.current = null;
    headerXmlRef.current = DEFAULT_TEI_HEADER_XML;
    setHeaderXml(DEFAULT_TEI_HEADER_XML);
    setFileName("untitled.tei.xml");
    setActiveTab("manuscript");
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

      const insertLineBreak = (
        editorState: EditorState,
        dispatch?: (tr: EditorState["tr"]) => void
      ) => {
        const { $from, from } = editorState.selection;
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
        if (dispatch) {
          const lbNode = teiSchema.nodes.lb.create();
          const tr = editorState.tr.replaceSelectionWith(lbNode);
          tr.setSelection(TextSelection.create(tr.doc, from + lbNode.nodeSize));
          dispatch(tr.scrollIntoView());
        }
        return true;
      };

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
            "Shift-Enter": insertLineBreak,
            Enter: (editorState, dispatch) => {
              // Inside a table <cell>, Enter inserts a visual line break (<lb/>)
              // instead of splitting the cell into ragged columns
              if (editorState.selection.$from.parent.type.name === "cell") {
                return insertLineBreak(editorState, dispatch);
              }
              return splitBlock(editorState, dispatch);
            },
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
            const serialized = serializeTeiXml(
              nextState.doc,
              headerXmlRef.current
            );
            setXmlOutput(serialized);
            setEntityRefCounts(countEntityRefsInDoc(nextState.doc));
            onXmlChangeRef.current?.(serialized);
          }
        },
      });

      viewRef.current = view;
      setEditorView(view);
      setSnapshot(getSelectionSnapshot(state));
      setEntityRefCounts(countEntityRefsInDoc(state.doc));
      setXmlOutput(serializeTeiXml(state.doc, headerXmlRef.current));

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
    parseError ?? schemaError ?? (fileStatus?.isError ? fileStatus.message : null);
  const wrapClass = wrapWidth === "off" ? "" : `tei-wrap-${wrapWidth}`;

  return (
    <div className="tei-editor-shell">
      {/* Contextual TEI Toolbar + File Bar + View Tabs */}
      <TeiToolbar
        view={editorView}
        snapshot={snapshot}
        activeTab={activeTab}
        onTabChange={setActiveTab}
        entityCount={entityCount}
        wrapWidth={wrapWidth}
        onWrapWidthChange={setWrapWidth}
        showTagLabels={showTagLabels}
        onToggleTagLabels={() => setShowTagLabels((prev) => !prev)}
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

      {/* Validation Status + Hybrid Schema Selector Row */}
      <div className="tei-status-row">
        <div
          role="status"
          aria-live="polite"
          className={`tei-validation-bar ${
            isValidating ? "is-validating" : isValid ? "is-valid" : "is-invalid"
          }`}
        >
          <span className="tei-status-icon" aria-hidden="true">
            {isValidating ? "◌" : isValid ? "✓" : "⚠"}
          </span>
          <span>
            {isValidating
              ? `Validating against ${selectedSchema.name}...`
              : isValid
                ? `Valid (${selectedSchema.name})`
                : `${issues.length} issue(s) against ${selectedSchema.name}`}
          </span>
        </div>

        <TeiSchemaBar
          schemas={schemas}
          selectedSchema={selectedSchema}
          isBusy={isSchemaBusy}
          busyLabel={schemaBusyLabel}
          onSelectSchema={(id) => void selectSchema(id)}
          onRefreshOfficial={(id) => void refreshOfficialSchema(id)}
          onUploadCustom={(file) => void uploadCustomSchema(file)}
          onRemoveSchema={(id) => void removeSchema(id)}
        />
      </div>

      {!isValidating && !isValid && (
        <ul className="tei-issues-list" role="alert" aria-label="Schema validation issues">
          {issues.map((issue, idx) => (
            <li key={`${issue.line}-${issue.column}-${idx}`} className="tei-issue-item">
              <span className="tei-issue-loc">
                Line {issue.line}:{issue.column}
              </span>
              <span className="tei-issue-msg">{issue.message}</span>
            </li>
          ))}
        </ul>
      )}

      {errorMessage && (
        <div role="alert" className="tei-error-banner">
          <span aria-hidden="true">⚠ </span>
          {errorMessage}
        </div>
      )}

      {/* Main Manuscript Workspace (kept mounted so switching tabs preserves ProseMirror state/history) */}
      <div
        className={`tei-workspace-grid ${
          activeTab !== "manuscript" ? "is-hidden" : ""
        }`}
      >
        <div
          ref={editorHostRef}
          className={`tei-editor-canvas ${wrapClass} ${showTagLabels ? "tei-show-labels" : ""}`}
        />
        <TeiAttributeInspector
          view={editorView}
          snapshot={snapshot}
          authorities={authorities}
          onQuickAddAuthority={(entry) => handleUpsertAuthority(entry)}
        />
      </div>

      {/* Entity Authorities Workspace (<listPerson>, <listPlace>, <listOrg>) */}
      {activeTab === "entities" && (
        <TeiAuthorityManager
          authorities={authorities}
          refCounts={entityRefCounts}
          onUpsertAuthority={handleUpsertAuthority}
          onDeleteAuthority={handleDeleteAuthority}
        />
      )}

      {/* Header Metadata Workspace (<teiHeader>) */}
      {activeTab === "header" && (
        <TeiHeaderEditor
          headerXml={headerXml}
          onHeaderXmlChange={handleHeaderXmlChange}
        />
      )}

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
