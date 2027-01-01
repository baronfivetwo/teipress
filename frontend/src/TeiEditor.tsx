import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { EditorState, NodeSelection, TextSelection } from "prosemirror-state";
import { EditorView } from "prosemirror-view";
import { baseKeymap, splitBlock, toggleMark } from "prosemirror-commands";
import { history, redo, undo } from "prosemirror-history";
import { keymap } from "prosemirror-keymap";
import {
  INITIAL_TEI_XML,
  parseTeiXml,
  serializeTeiXmlWithLineMap,
  teiSchema,
  type SerializedTeiResult,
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
import {
  createValidationPlugin,
  resolveValidationIssueTarget,
  validationPluginKey,
} from "./validationPlugin";
import { useTeiValidation, type ValidationIssue } from "./useTeiValidation";
import { useTeiSchemas } from "./useTeiSchemas";
import { getSelectionSnapshot, type SelectionSnapshot } from "./selectionUtils";
import {
  countEntityRefsInDoc,
  insertTeiMilestone,
  renameEntityRefsInDoc,
  updateNodeAttr,
} from "./teiCommands";
import { TeiToolbar, type EditorTab } from "./TeiToolbar";
import { TeiAttributeInspector } from "./TeiAttributeInspector";
import { TeiHeaderEditor } from "./TeiHeaderEditor";
import { TeiAuthorityManager } from "./TeiAuthorityManager";
import { TeiSchemaBar } from "./TeiSchemaBar";
import { TeiOutlineSidebar } from "./TeiOutlineSidebar";
import { extractDocumentOutline, type OutlineItem } from "./outlineUtils";
import { TeiCommandPalette } from "./TeiCommandPalette";
import { TeiXmlPane, type XmlPaneLayout } from "./TeiXmlPane";
import { computeXmlSelectionSync } from "./xmlHighlightUtils";
import { TeiFacsimilePane, type FacsimilePage } from "./TeiFacsimilePane";
import { TeiSpecialCharKeyboard } from "./TeiSpecialCharKeyboard";
import { TeiExportModal } from "./TeiExportModal";
import { TeiStatsModal } from "./TeiStatsModal";
import { computeDocumentStats } from "./statsUtils";
import { buildApiUrl, confirmAction } from "./tauriBridge";
import {
  loadDocumentDirection,
  saveDocumentDirection,
  type DocumentDirection,
} from "./bidiUtils";
import {
  clearRecoveryDraft,
  loadRecoveryDraft,
  saveRecoveryDraft,
  type RecoveryDraft,
} from "./draftRecovery";
import {
  openTeiFile,
  pickImportDocument,
  saveTeiFile,
  type TeiFileHandle,
} from "./fileUtils";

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
  const [serializedState, setSerializedState] = useState<SerializedTeiResult>(
    () => serializeTeiXmlWithLineMap(initialDoc, initialHeaderXml)
  );
  const xmlOutput = serializedState.xml;
  const [lastSavedXml, setLastSavedXml] = useState(
    () => serializeTeiXmlWithLineMap(initialDoc, initialHeaderXml).xml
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
  const [outlineItems, setOutlineItems] = useState<OutlineItem[]>(() =>
    extractDocumentOutline(initialDoc)
  );
  const [showTagLabels, setShowTagLabels] = useState(true);
  const [showOutline, setShowOutline] = useState(true);
  const [showFacsimile, setShowFacsimile] = useState(false);
  const [showCharKeyboard, setShowCharKeyboard] = useState(false);
  const [docDirection, setDocDirection] = useState<DocumentDirection>(() =>
    loadDocumentDirection()
  );

  const handleChangeDocDirection = useCallback((next: DocumentDirection) => {
    setDocDirection(next);
    saveDocumentDirection(next);
  }, []);
  const [importedFacsimileDeck, setImportedFacsimileDeck] = useState<{
    key: number;
    title: string;
    pages: FacsimilePage[];
  } | null>(null);
  const [isExportOpen, setIsExportOpen] = useState(false);
  const [isStatsOpen, setIsStatsOpen] = useState(false);
  const [outlineBeforeSide, setOutlineBeforeSide] = useState<boolean | null>(
    null
  );
  const [docSnapshot, setDocSnapshot] = useState(() => initialDoc);
  const [isPaletteOpen, setIsPaletteOpen] = useState(false);
  const [xmlCollapsed, setXmlCollapsed] = useState(false);
  const [xmlLayout, setXmlLayout] = useState<XmlPaneLayout>("bottom");
  const [sideRailWidth, setSideRailWidth] = useState(460);
  const [dualRailWidth, setDualRailWidth] = useState<number | null>(null);
  const [isResizingSplit, setIsResizingSplit] = useState(false);
  const splitContainerRef = useRef<HTMLDivElement | null>(null);
  const [isEditingXml, setIsEditingXml] = useState(false);
  const [draftSavedAt, setDraftSavedAt] = useState<string | null>(null);
  const [recoveryDraft, setRecoveryDraft] = useState<RecoveryDraft | null>(
    () => {
      const saved = loadRecoveryDraft();
      if (!saved) return null;
      return saved.xml.trim() === INITIAL_TEI_XML.trim() ? null : saved;
    }
  );
  const [activeTab, setActiveTab] = useState<EditorTab>("manuscript");

  const authorities = useMemo(
    () => parseAuthoritiesFromHeader(headerXml),
    [headerXml]
  );
  const entityCount =
    authorities.persons.length +
    authorities.places.length +
    authorities.orgs.length;

  const docStats = useMemo(
    () => computeDocumentStats(docSnapshot, authorities, entityRefCounts),
    [docSnapshot, authorities, entityRefCounts]
  );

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
      const nextSerialized = serializeTeiXmlWithLineMap(doc, nextHeaderXml);
      setSerializedState(nextSerialized);
      onXmlChangeRef.current?.(nextSerialized.xml);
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
        clearRecoveryDraft();
        setRecoveryDraft(null);
        setDraftSavedAt(null);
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
    try {
      const result = await openTeiFile();
      if (result.cancelled) return;

      // Validate that both <text> and <teiHeader> parse cleanly before prompting or replacing editor state
      const parsed = parseTeiXml(result.xml);
      const parsedHeader = extractTeiHeader(result.xml);
      const nextSerialized = serializeTeiXmlWithLineMap(parsed, parsedHeader);

      if (
        isDirty &&
        !(await confirmAction(
          `You have unsaved changes. Discard them and open ${result.fileName}?`,
          "Unsaved Changes"
        ))
      ) {
        return;
      }

      fileHandleRef.current = result.handle;
      headerXmlRef.current = parsedHeader;
      setHeaderXml(parsedHeader);
      setFileName(result.fileName);
      setIsEditingXml(false);
      clearRecoveryDraft();
      setRecoveryDraft(null);
      setDraftSavedAt(null);
      setLoadedSource((prev) => ({
        xml: result.xml,
        version: (prev?.version ?? 0) + 1,
      }));
      setSerializedState(nextSerialized);
      setLastSavedXml(nextSerialized.xml);
      setFileStatus({ message: `Opened ${result.fileName}` });
      onXmlChangeRef.current?.(nextSerialized.xml);
    } catch (err) {
      setFileStatus({
        message:
          err instanceof Error ? err.message : "Failed to open TEI XML file.",
        isError: true,
      });
    }
  }, [isDirty]);

  const handleClose = useCallback(async () => {
    if (
      isDirty &&
      !(await confirmAction(
        "You have unsaved changes. Discard them and close the current document?",
        "Unsaved Changes"
      ))
    ) {
      return;
    }

    const blankDoc = parseTeiXml(INITIAL_TEI_XML);
    const blankSerialized = serializeTeiXmlWithLineMap(
      blankDoc,
      DEFAULT_TEI_HEADER_XML
    );

    fileHandleRef.current = null;
    headerXmlRef.current = DEFAULT_TEI_HEADER_XML;
    setHeaderXml(DEFAULT_TEI_HEADER_XML);
    setFileName("untitled.tei.xml");
    setActiveTab("manuscript");
    setIsEditingXml(false);
    clearRecoveryDraft();
    setRecoveryDraft(null);
    setDraftSavedAt(null);
    setLoadedSource((prev) => ({
      xml: INITIAL_TEI_XML,
      version: (prev?.version ?? 0) + 1,
    }));
    setSerializedState(blankSerialized);
    setLastSavedXml(blankSerialized.xml);
    setFileStatus({ message: "Closed document" });
    onXmlChangeRef.current?.(blankSerialized.xml);
  }, [isDirty]);

  const handleApplyRawXml = useCallback((rawXml: string): string | null => {
    try {
      const parsedDoc = parseTeiXml(rawXml);
      const parsedHeader = extractTeiHeader(rawXml);
      const nextSerialized = serializeTeiXmlWithLineMap(parsedDoc, parsedHeader);

      headerXmlRef.current = parsedHeader;
      setHeaderXml(parsedHeader);
      setLoadedSource((prev) => ({
        xml: rawXml,
        version: (prev?.version ?? 0) + 1,
      }));
      setSerializedState(nextSerialized);
      setIsEditingXml(false);
      setFileStatus({ message: "Applied raw XML changes" });
      onXmlChangeRef.current?.(nextSerialized.xml);
      return null;
    } catch (err) {
      return err instanceof Error
        ? err.message
        : "Failed to parse raw TEI XML.";
    }
  }, []);

  const handleRestoreDraft = useCallback(() => {
    if (!recoveryDraft) return;
    try {
      const parsedDoc = parseTeiXml(recoveryDraft.xml);
      const parsedHeader = extractTeiHeader(recoveryDraft.xml);
      const nextSerialized = serializeTeiXmlWithLineMap(parsedDoc, parsedHeader);

      headerXmlRef.current = parsedHeader;
      setHeaderXml(parsedHeader);
      setFileName(recoveryDraft.fileName);
      setLoadedSource((prev) => ({
        xml: recoveryDraft.xml,
        version: (prev?.version ?? 0) + 1,
      }));
      setSerializedState(nextSerialized);
      setRecoveryDraft(null);
      setFileStatus({ message: `Restored draft of ${recoveryDraft.fileName}` });
      onXmlChangeRef.current?.(nextSerialized.xml);
    } catch (err) {
      setFileStatus({
        message:
          err instanceof Error
            ? `Could not restore draft: ${err.message}`
            : "Could not restore saved draft.",
        isError: true,
      });
    }
  }, [recoveryDraft]);

  const handleDismissDraft = useCallback(() => {
    clearRecoveryDraft();
    setRecoveryDraft(null);
  }, []);

  const handleJumpToIssue = useCallback(
    (issue: ValidationIssue) => {
      const target = resolveValidationIssueTarget(
        issue,
        serializedState.locations,
        serializedState.headerStartLine,
        serializedState.headerEndLine
      );
      if (!target) return;

      if (target.area === "header") {
        setActiveTab("header");
        return;
      }
      if (target.area === "entities") {
        setActiveTab("entities");
        return;
      }

      setActiveTab("manuscript");
      const view = viewRef.current;
      if (!view) return;

      const { doc } = view.state;
      const loc = target.location;
      const maxPos = Math.max(doc.content.size - 1, 1);

      let tr = view.state.tr;
      if (loc.kind === "inline-node" && loc.from >= 0 && loc.from < doc.content.size) {
        tr = tr.setSelection(NodeSelection.create(doc, loc.from));
      } else if (loc.kind === "mark" && loc.from < loc.to && loc.to <= doc.content.size) {
        tr = tr.setSelection(TextSelection.create(doc, loc.from, loc.to));
      } else {
        const safePos = Math.min(Math.max(loc.from + 1, 1), maxPos);
        tr = tr.setSelection(TextSelection.near(doc.resolve(safePos)));
      }

      view.dispatch(tr.scrollIntoView());
      view.focus();
    },
    [serializedState]
  );

  const handleXmlLineClick = useCallback(
    (lineNumber: number) => {
      handleJumpToIssue({
        line: lineNumber,
        column: 0,
        message: "",
        severity: "warning",
      });
    },
    [handleJumpToIssue]
  );

  const handleImport = useCallback(async () => {
    try {
      const picked = await pickImportDocument();
      if (picked.cancelled) return;

      const apiUrl = await buildApiUrl("/api/convert/import");
      const res = await fetch(apiUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fileName: picked.fileName,
          content: picked.content,
          base64Content: picked.base64Content,
        }),
      });
      if (!res.ok) {
        let detail = `Import failed (${res.status})`;
        try {
          const errBody = (await res.json()) as { message?: string };
          if (errBody?.message) detail = errBody.message;
        } catch {
          // Keep HTTP status fallback
        }
        throw new Error(detail);
      }

      const imported = (await res.json()) as {
        xml: string;
        suggestedFileName: string;
        sourceFormat: string;
        facsimileImages?: {
          fileName: string;
          label: string;
          facsRef: string;
          mimeType: string;
          base64Data: string;
        }[];
      };

      const parsedDoc = parseTeiXml(imported.xml);
      const parsedHeader = extractTeiHeader(imported.xml);
      const nextSerialized = serializeTeiXmlWithLineMap(
        parsedDoc,
        parsedHeader
      );

      if (
        isDirty &&
        !(await confirmAction(
          `You have unsaved changes. Discard them and load ${picked.fileName}?`,
          "Unsaved Changes"
        ))
      ) {
        return;
      }

      fileHandleRef.current = null;
      headerXmlRef.current = parsedHeader;
      setHeaderXml(parsedHeader);
      setFileName(imported.suggestedFileName || "imported.tei.xml");
      setActiveTab("manuscript");
      setIsEditingXml(false);
      clearRecoveryDraft();
      setRecoveryDraft(null);
      setDraftSavedAt(null);
      setLoadedSource((prev) => ({
        xml: imported.xml,
        version: (prev?.version ?? 0) + 1,
      }));
      setDocSnapshot(parsedDoc);
      setSerializedState(nextSerialized);

      if (imported.facsimileImages && imported.facsimileImages.length > 0) {
        const pages: FacsimilePage[] = imported.facsimileImages.map(
          (img, idx) => ({
            id: `imported-${idx}-${img.fileName}`,
            label: img.label || img.fileName,
            imageUrl: `data:${img.mimeType};base64,${img.base64Data}`,
            facsRef: img.facsRef,
          })
        );
        setImportedFacsimileDeck((prev) => ({
          key: (prev?.key ?? 0) + 1,
          title: picked.fileName,
          pages,
        }));
        if (window.innerWidth < 1560 && showOutline) {
          setOutlineBeforeSide(true);
          setShowOutline(false);
        }
        setShowFacsimile(true);
        setFileStatus({
          message: `Imported ${picked.fileName} (${pages.length} facsimile scan${pages.length === 1 ? "" : "s"} linked)`,
        });
      } else {
        setFileStatus({ message: `Imported ${picked.fileName}` });
      }

      onXmlChangeRef.current?.(nextSerialized.xml);
    } catch (err) {
      setFileStatus({
        message:
          err instanceof Error
            ? err.message
            : "Failed to import document into TEI.",
        isError: true,
      });
    }
  }, [isDirty, showOutline]);

  const handleToggleFacsimile = useCallback(() => {
    setShowFacsimile((prev) => {
      const next = !prev;
      if (next && window.innerWidth < 1560 && showOutline) {
        setOutlineBeforeSide(true);
        setShowOutline(false);
      } else if (!next && xmlLayout !== "side" && outlineBeforeSide !== null) {
        setShowOutline(outlineBeforeSide);
        setOutlineBeforeSide(null);
      }
      return next;
    });
  }, [showOutline, xmlLayout, outlineBeforeSide]);

  const handleToggleXmlLayout = useCallback(() => {
    setXmlLayout((prev) => {
      const next: XmlPaneLayout = prev === "bottom" ? "side" : "bottom";
      if (next === "side") {
        // Auto-collapse Outline on standard screens so the manuscript gets full width
        if (window.innerWidth < 1560 && showOutline) {
          setOutlineBeforeSide(true);
          setShowOutline(false);
        } else {
          setOutlineBeforeSide(null);
        }
      } else if (!showFacsimile && outlineBeforeSide !== null) {
        setShowOutline(outlineBeforeSide);
        setOutlineBeforeSide(null);
      }
      return next;
    });
  }, [showOutline, showFacsimile, outlineBeforeSide]);

  const handleStartSplitResize = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      e.preventDefault();
      const container = splitContainerRef.current;
      if (!container) return;

      const isDual =
        activeTab === "manuscript" &&
        showFacsimile &&
        !xmlCollapsed &&
        xmlLayout === "side";

      setIsResizingSplit(true);
      const rect = container.getBoundingClientRect();

      const onMove = (moveEvent: PointerEvent) => {
        const nextRight = rect.right - moveEvent.clientX;
        if (isDual) {
          const minRight = 480;
          const maxRight = Math.max(minRight, Math.floor(rect.width * 0.72));
          setDualRailWidth(
            Math.min(maxRight, Math.max(minRight, Math.round(nextRight)))
          );
        } else {
          const minRight = 320;
          const maxRight = Math.max(minRight, Math.floor(rect.width * 0.62));
          setSideRailWidth(
            Math.min(maxRight, Math.max(minRight, Math.round(nextRight)))
          );
        }
      };

      const onUp = () => {
        setIsResizingSplit(false);
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
      };

      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
    },
    [activeTab, showFacsimile, xmlCollapsed, xmlLayout]
  );

  // Auto-save recovery draft to localStorage when document has unsaved edits
  useEffect(() => {
    if (!isDirty) return;
    if (xmlOutput.trim() === INITIAL_TEI_XML.trim()) return;

    const timer = window.setTimeout(() => {
      saveRecoveryDraft(xmlOutput, fileName);
      const time = new Date().toLocaleTimeString([], {
        hour: "numeric",
        minute: "2-digit",
      });
      setDraftSavedAt(time);
    }, 1500);

    return () => window.clearTimeout(timer);
  }, [isDirty, xmlOutput, fileName]);

  // Standard word-processor keyboard shortcuts: Ctrl/Cmd+S, Ctrl/Cmd+Shift+S, Ctrl/Cmd+O, Ctrl/Cmd+K / Ctrl/Cmd+Shift+P
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey) return;
      const key = e.key.toLowerCase();

      if (key === "s" || e.code === "KeyS") {
        e.preventDefault();
        e.stopPropagation();
        void handleSave(e.shiftKey);
      } else if ((key === "o" || e.code === "KeyO") && !e.shiftKey) {
        e.preventDefault();
        e.stopPropagation();
        void handleOpen();
      } else if (
        ((key === "k" || e.code === "KeyK") && !e.shiftKey) ||
        ((key === "p" || e.code === "KeyP") && e.shiftKey)
      ) {
        e.preventDefault();
        e.stopPropagation();
        setIsPaletteOpen((prev) => !prev);
      } else if ((key === "." || e.code === "Period") && !e.shiftKey) {
        e.preventDefault();
        e.stopPropagation();
        setShowCharKeyboard((prev) => !prev);
      }
    };

    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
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
            const nextSerialized = serializeTeiXmlWithLineMap(
              nextState.doc,
              headerXmlRef.current
            );
            setDocSnapshot(nextState.doc);
            setSerializedState(nextSerialized);
            setEntityRefCounts(countEntityRefsInDoc(nextState.doc));
            setOutlineItems(extractDocumentOutline(nextState.doc));
            onXmlChangeRef.current?.(nextSerialized.xml);
          }
        },
      });

      viewRef.current = view;
      setEditorView(view);
      setDocSnapshot(state.doc);
      setSnapshot(getSelectionSnapshot(state));
      setEntityRefCounts(countEntityRefsInDoc(state.doc));
      setOutlineItems(extractDocumentOutline(state.doc));
      setSerializedState(
        serializeTeiXmlWithLineMap(state.doc, headerXmlRef.current)
      );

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
    view.dispatch(
      view.state.tr.setMeta(validationPluginKey, {
        issues,
        locations: serializedState.locations,
        headerStartLine: serializedState.headerStartLine,
        headerEndLine: serializedState.headerEndLine,
      })
    );
  }, [issues, serializedState]);

  const errorLines = useMemo(() => {
    const set = new Set<number>();
    for (const issue of issues) {
      if (issue.line > 0) set.add(issue.line);
    }
    return set;
  }, [issues]);

  const xmlSelectionSync = useMemo(
    () =>
      snapshot
        ? computeXmlSelectionSync(serializedState, snapshot.from, snapshot.to)
        : undefined,
    [serializedState, snapshot]
  );

  const errorMessage =
    parseError ?? schemaError ?? (fileStatus?.isError ? fileStatus.message : null);
  const wrapClass = "tei-wrap-120";
  const isSideBySideXml =
    activeTab === "manuscript" && !xmlCollapsed && xmlLayout === "side";
  const isSideFacsimile = activeTab === "manuscript" && showFacsimile;
  const hasRightRail = isSideBySideXml || isSideFacsimile;
  const hasDualRightRail = isSideBySideXml && isSideFacsimile;
  const selectedPbPos =
    snapshot?.selectedMilestone?.name === "pb"
      ? snapshot.selectedMilestone.pos
      : null;
  const activePbFacs =
    snapshot?.selectedMilestone?.name === "pb"
      ? snapshot.selectedMilestone.attrs.facs || null
      : null;

  return (
    <div className="tei-editor-shell">
      {/* Auto-Save Draft Recovery Banner */}
      {recoveryDraft && (
        <div className="tei-recovery-banner" role="status">
          <span>
            Recovered unsaved draft of <code>{recoveryDraft.fileName}</code>{" "}
            from{" "}
            {new Date(recoveryDraft.savedAt).toLocaleString([], {
              month: "short",
              day: "numeric",
              hour: "numeric",
              minute: "2-digit",
            })}
            .
          </span>
          <div className="tei-recovery-actions">
            <button
              type="button"
              className="tei-file-btn tei-file-btn-primary"
              onClick={handleRestoreDraft}
            >
              Restore Draft
            </button>
            <button
              type="button"
              className="tei-file-btn"
              onClick={handleDismissDraft}
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Contextual TEI Toolbar + File Bar + View Tabs */}
      <TeiToolbar
        view={editorView}
        snapshot={snapshot}
        activeTab={activeTab}
        onTabChange={setActiveTab}
        entityCount={entityCount}
        showTagLabels={showTagLabels}
        onToggleTagLabels={() => setShowTagLabels((prev) => !prev)}
        showOutline={showOutline}
        onToggleOutline={() => setShowOutline((prev) => !prev)}
        showFacsimile={showFacsimile}
        onToggleFacsimile={handleToggleFacsimile}
        showCharKeyboard={showCharKeyboard}
        onToggleCharKeyboard={() => setShowCharKeyboard((prev) => !prev)}
        docDirection={docDirection}
        onChangeDocDirection={handleChangeDocDirection}
        onOpenPalette={() => setIsPaletteOpen(true)}
        fileName={fileName}
        isDirty={isDirty}
        draftSavedAt={draftSavedAt}
        fileStatusMessage={
          fileStatus && !fileStatus.isError ? fileStatus.message : null
        }
        onOpen={() => void handleOpen()}
        onImport={() => void handleImport()}
        onSave={() => void handleSave(false)}
        onSaveAs={() => void handleSave(true)}
        onExport={() => setIsExportOpen(true)}
        onClose={() => void handleClose()}
      />

      {/* Validation Status + Live Stats Pill + Hybrid Schema Selector Row */}
      <div className="tei-status-row">
        <div className="tei-status-left">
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

          <button
            type="button"
            className="tei-stats-pill"
            onClick={() => setIsStatsOpen(true)}
            title="View full Document & Tag Statistics"
          >
            <span>{docStats.words.toLocaleString()} words</span>
            <span aria-hidden="true">·</span>
            <span>{docStats.totalAnnotations.toLocaleString()} tags</span>
          </button>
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
              <button
                type="button"
                className="tei-issue-btn"
                onClick={() => handleJumpToIssue(issue)}
                title="Jump directly to this validation issue"
              >
                <span className="tei-issue-loc">
                  Line {issue.line}:{issue.column}
                </span>
                <span className="tei-issue-msg">{issue.message}</span>
                <span className="tei-issue-jump" aria-hidden="true">
                  Jump →
                </span>
              </button>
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

      {showCharKeyboard && (
        <TeiSpecialCharKeyboard
          view={editorView}
          onClose={() => setShowCharKeyboard(false)}
        />
      )}

      <div
        ref={splitContainerRef}
        className={`tei-main-split ${hasRightRail ? "is-side-xml" : ""} ${
          hasDualRightRail ? "is-dual-rail" : ""
        } ${isResizingSplit ? "is-resizing" : ""}`}
        style={
          hasRightRail
            ? ({
                "--tei-side-rail-width": `${sideRailWidth}px`,
                ...(dualRailWidth !== null
                  ? { "--tei-dual-rail-width": `${dualRailWidth}px` }
                  : {}),
              } as React.CSSProperties)
            : undefined
        }
      >
        {/* Main Manuscript Workspace (kept mounted so switching tabs preserves ProseMirror state/history) */}
        <div
          className={`tei-workspace-grid ${showOutline ? "has-outline" : ""} ${
            hasRightRail ? "is-side-mode" : ""
          } ${activeTab !== "manuscript" ? "is-hidden" : ""}`}
        >
          {showOutline && (
            <TeiOutlineSidebar
              view={editorView}
              snapshot={snapshot}
              items={outlineItems}
              onClose={() => setShowOutline(false)}
            />
          )}
          <div
            ref={editorHostRef}
            dir={docDirection === "auto" ? undefined : docDirection}
            className={`tei-editor-canvas ${wrapClass} is-dir-${docDirection} ${showTagLabels ? "tei-show-labels" : ""}`}
          />
          {!hasRightRail && (
            <TeiAttributeInspector
              view={editorView}
              snapshot={snapshot}
              authorities={authorities}
              onQuickAddAuthority={(entry) => handleUpsertAuthority(entry)}
            />
          )}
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

        {/* Right Rail (Facsimile Viewer and/or Side-by-Side XML + stacked Inspector) */}
        {hasRightRail ? (
          <>
            <div
              className="tei-split-resizer"
              role="separator"
              aria-orientation="vertical"
              aria-label="Resize manuscript and side panel"
              tabIndex={0}
              onPointerDown={handleStartSplitResize}
              onKeyDown={(e) => {
                if (e.key === "ArrowLeft") {
                  e.preventDefault();
                  if (hasDualRightRail) {
                    setDualRailWidth((w) => Math.min((w ?? 760) + 30, 1200));
                  } else {
                    setSideRailWidth((w) => Math.min(w + 30, 900));
                  }
                } else if (e.key === "ArrowRight") {
                  e.preventDefault();
                  if (hasDualRightRail) {
                    setDualRailWidth((w) => Math.max((w ?? 760) - 30, 480));
                  } else {
                    setSideRailWidth((w) => Math.max(w - 30, 320));
                  }
                }
              }}
              title="Drag to resize Manuscript and side panel"
            />
            <div className={`tei-side-rail ${hasDualRightRail ? "is-dual-rail" : ""}`}>
              {isSideFacsimile && (
                <TeiFacsimilePane
                  key={importedFacsimileDeck?.key ?? 0}
                  initialPages={importedFacsimileDeck?.pages}
                  initialSourceTitle={importedFacsimileDeck?.title}
                  canInsertPb={Boolean(snapshot?.canInsertInlineNode)}
                  selectedPbPos={selectedPbPos}
                  activePbFacs={activePbFacs}
                  onInsertPb={(n, facs) => {
                    if (editorView) {
                      insertTeiMilestone(editorView, "pb", { n, facs });
                    }
                  }}
                  onLinkSelectedPb={(pos, facs) => {
                    if (editorView) {
                      updateNodeAttr(editorView, pos, "facs", facs);
                    }
                  }}
                  onClose={handleToggleFacsimile}
                />
              )}
              {isSideBySideXml && (
                <TeiXmlPane
                  xml={xmlOutput}
                  wrapClass={wrapClass}
                  errorLines={errorLines}
                  selectionSync={xmlSelectionSync}
                  collapsed={xmlCollapsed}
                  layout={xmlLayout}
                  isEditing={isEditingXml}
                  onToggleCollapsed={() => setXmlCollapsed((prev) => !prev)}
                  onToggleLayout={handleToggleXmlLayout}
                  onStartEdit={() => {
                    setXmlCollapsed(false);
                    setIsEditingXml(true);
                  }}
                  onCancelEdit={() => setIsEditingXml(false)}
                  onApplyXml={handleApplyRawXml}
                  onLineClick={handleXmlLineClick}
                />
              )}
              {!isSideFacsimile && (
                <TeiAttributeInspector
                  view={editorView}
                  snapshot={snapshot}
                  authorities={authorities}
                  onQuickAddAuthority={(entry) => handleUpsertAuthority(entry)}
                />
              )}
            </div>
          </>
        ) : null}
      </div>

      {/* Horizontal Docked Tag Inspector between Workspace and XML Preview when Facsimile Viewer is visible */}
      {isSideFacsimile && (
        <TeiAttributeInspector
          view={editorView}
          snapshot={snapshot}
          authorities={authorities}
          onQuickAddAuthority={(entry) => handleUpsertAuthority(entry)}
          layout="docked"
        />
      )}

      {/* Docked Bottom XML Pane when not rendered inside the right rail */}
      {!isSideBySideXml && (
        <TeiXmlPane
          xml={xmlOutput}
          wrapClass={wrapClass}
          errorLines={errorLines}
          selectionSync={xmlSelectionSync}
          collapsed={xmlCollapsed}
          layout={xmlLayout}
          isEditing={isEditingXml}
          onToggleCollapsed={() => setXmlCollapsed((prev) => !prev)}
          onToggleLayout={handleToggleXmlLayout}
          onStartEdit={() => {
            setXmlCollapsed(false);
            setIsEditingXml(true);
          }}
          onCancelEdit={() => setIsEditingXml(false)}
          onApplyXml={handleApplyRawXml}
          onLineClick={handleXmlLineClick}
        />
      )}

      {/* Quick-Tag Command Palette (Ctrl/Cmd+K) */}
      {isPaletteOpen && (
        <TeiCommandPalette
          view={editorView}
          snapshot={snapshot}
          showOutline={showOutline}
          showFacsimile={showFacsimile}
          showCharKeyboard={showCharKeyboard}
          docDirection={docDirection}
          onToggleOutline={() => setShowOutline((prev) => !prev)}
          onToggleFacsimile={handleToggleFacsimile}
          onToggleCharKeyboard={() => setShowCharKeyboard((prev) => !prev)}
          onChangeDocDirection={handleChangeDocDirection}
          onOpenStats={() => setIsStatsOpen(true)}
          onImportDocument={() => void handleImport()}
          onOpenExport={() => setIsExportOpen(true)}
          onToggleXmlPane={() => setXmlCollapsed((prev) => !prev)}
          onEditRawXml={() => {
            setXmlCollapsed(false);
            setIsEditingXml(true);
          }}
          onSwitchTab={setActiveTab}
          onClose={() => setIsPaletteOpen(false)}
        />
      )}

      {/* Export & Reading View Modal */}
      {isExportOpen && (
        <TeiExportModal
          xml={xmlOutput}
          fileName={fileName}
          onClose={() => setIsExportOpen(false)}
        />
      )}

      {/* Document & Tag Statistics Modal */}
      {isStatsOpen && (
        <TeiStatsModal
          stats={docStats}
          onClose={() => setIsStatsOpen(false)}
        />
      )}
    </div>
  );
}
