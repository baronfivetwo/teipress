package com.hds.teieditor.service;

import com.hds.teieditor.dto.ImportResponse;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Converts scholarly LaTeX (.tex) documents—including TeiPress's own LaTeX exports
 * and XeLaTeX/LuaLaTeX polyglossia RTL documents—into schema-valid TEI P5 XML.
 */
final class LatexImportParser {

    private static final String TEI_NS = "http://www.tei-c.org/ns/1.0";

    private static final Pattern BEGIN_DOC = Pattern.compile("\\\\begin\\{document\\}");
    private static final Pattern END_DOC = Pattern.compile("\\\\end\\{document\\}");
    private static final Pattern SET_MAIN_LANG = Pattern.compile("\\\\setmainlanguage(?:\\[[^\\]]*\\])?\\{([^}]+)\\}");

    private static final Map<String, String> POLYGLOSSIA_TO_BCP47 = Map.ofEntries(
        Map.entry("english", "en"),
        Map.entry("hebrew", "he"),
        Map.entry("arabic", "ar"),
        Map.entry("syriac", "syr"),
        Map.entry("persian", "fa"),
        Map.entry("farsi", "fa"),
        Map.entry("urdu", "ur"),
        Map.entry("yiddish", "yi"),
        Map.entry("greek", "grc"),
        Map.entry("latin", "la"),
        Map.entry("french", "fr"),
        Map.entry("german", "de"),
        Map.entry("irish", "ga"),
        Map.entry("welsh", "cy"),
        Map.entry("spanish", "es"),
        Map.entry("italian", "it")
    );

    private static final Map<String, String> TEXT_LANG_COMMANDS = Map.of(
        "texthebrew", "he",
        "textarabic", "ar",
        "textsyriac", "syr",
        "textpersian", "fa",
        "texturdu", "ur",
        "textyiddish", "yi",
        "textgreek", "grc",
        "textlatin", "la",
        "textenglish", "en"
    );

    private record SectionDraft(String head, List<String> blocks) {}

    private LatexImportParser() {}

    static ImportResponse importLatex(String rawLatex, String fileName) {
        String baseTitle = stripExtension(fileName);
        String cleaned = stripComments(rawLatex.replace("\r\n", "\n").replace("\r", "\n"));

        String preamble = "";
        String body = cleaned;

        Matcher beginMatcher = BEGIN_DOC.matcher(cleaned);
        if (beginMatcher.find()) {
            preamble = cleaned.substring(0, beginMatcher.start());
            int bodyStart = beginMatcher.end();
            Matcher endMatcher = END_DOC.matcher(cleaned);
            if (endMatcher.find(bodyStart)) {
                body = cleaned.substring(bodyStart, endMatcher.start());
            } else {
                body = cleaned.substring(bodyStart);
            }
        }

        String title = extractPreambleCommand(preamble, "title");
        if (title == null || title.isBlank()) {
            title = baseTitle;
        }
        String author = extractPreambleCommand(preamble, "author");
        String mainLang = detectMainLanguage(preamble);

        List<SectionDraft> sections = new ArrayList<>();
        SectionDraft[] currentHolder = new SectionDraft[] { new SectionDraft(null, new ArrayList<>()) };
        parseBodyBlocks(body, null, sections, currentHolder);

        SectionDraft current = currentHolder[0];
        if (current.head() != null || !current.blocks().isEmpty() || sections.isEmpty()) {
            sections.add(current);
        }

        // If no explicit \setmainlanguage was declared, check if body is predominantly RTL
        if (mainLang.isBlank()) {
            String plainSample = body.replaceAll("\\\\[a-zA-Z@]+\\*?(?:\\[[^\\]]*\\])?", " ");
            if (TeiConversionService.isPredominantlyRtl(plainSample)) {
                mainLang = TeiConversionService.detectPrimaryRtlLang(plainSample);
            }
        }

        String teiXml = assembleTei(
            title,
            author,
            mainLang,
            "Imported from LaTeX (" + fileName + ")",
            sections
        );
        return new ImportResponse(teiXml, baseTitle + ".tei.xml", "latex", List.of());
    }

    private static void parseBodyBlocks(
        String text,
        String activeLang,
        List<SectionDraft> sections,
        SectionDraft[] currentHolder
    ) {
        int len = text.length();
        int i = 0;
        StringBuilder paraBuf = new StringBuilder();

        while (i < len) {
            // Skip blank lines as paragraph boundaries
            if (text.charAt(i) == '\n') {
                int j = i + 1;
                while (j < len && (text.charAt(j) == ' ' || text.charAt(j) == '\t')) j++;
                if (j < len && text.charAt(j) == '\n') {
                    flushParagraph(paraBuf, activeLang, currentHolder[0]);
                    i = j + 1;
                    while (i < len && (text.charAt(i) == '\n' || text.charAt(i) == ' ' || text.charAt(i) == '\t')) i++;
                    continue;
                }
                paraBuf.append('\n');
                i++;
                continue;
            }

            if (text.charAt(i) == '\\') {
                // Check \begin{env}
                if (text.startsWith("\\begin{", i)) {
                    int envClose = text.indexOf('}', i + 7);
                    if (envClose > i + 7) {
                        String envName = text.substring(i + 7, envClose).trim();
                        int endPos = findMatchingEndEnv(text, envClose + 1, envName);
                        if (endPos >= 0) {
                            String inner = text.substring(envClose + 1, endPos);
                            int afterEnd = endPos + ("\\end{" + envName + "}").length();

                            flushParagraph(paraBuf, activeLang, currentHolder[0]);
                            handleEnvironment(envName, inner, activeLang, sections, currentHolder);
                            i = afterEnd;
                            continue;
                        }
                    }
                }

                // Check structural commands: \chapter, \section, \subsection, \subsubsection
                CmdMatch sec = matchCommandWithBraceArg(text, i, List.of("chapter", "section", "subsection", "subsubsection"));
                if (sec != null) {
                    flushParagraph(paraBuf, activeLang, currentHolder[0]);
                    String headInline = convertInline(sec.arg()).trim();
                    if (!headInline.isEmpty()) {
                        if (currentHolder[0].head() != null || !currentHolder[0].blocks().isEmpty()) {
                            sections.add(currentHolder[0]);
                        }
                        currentHolder[0] = new SectionDraft(headInline, new ArrayList<>());
                    }
                    i = sec.nextIndex();
                    continue;
                }

                // Skip non-content layout directives
                CmdMatch skipNoArg = matchStandaloneCommand(text, i, List.of(
                    "maketitle", "tableofcontents", "newpage", "clearpage", "cleardoublepage",
                    "pagebreak", "noindent", "bigskip", "medskip", "smallskip", "par", "centering"
                ));
                if (skipNoArg != null) {
                    if ("par".equals(skipNoArg.name())) {
                        flushParagraph(paraBuf, activeLang, currentHolder[0]);
                    }
                    i = skipNoArg.nextIndex();
                    continue;
                }
            }

            paraBuf.append(text.charAt(i));
            i++;
        }

        flushParagraph(paraBuf, activeLang, currentHolder[0]);
    }

    private static void handleEnvironment(
        String envName,
        String inner,
        String activeLang,
        List<SectionDraft> sections,
        SectionDraft[] currentHolder
    ) {
        String lowerEnv = envName.toLowerCase(Locale.ROOT);

        // Polyglossia / Babel language environment (e.g., \begin{hebrew}...\end{hebrew})
        if (POLYGLOSSIA_TO_BCP47.containsKey(lowerEnv)) {
            String langCode = POLYGLOSSIA_TO_BCP47.get(lowerEnv);
            parseBodyBlocks(inner, langCode, sections, currentHolder);
            return;
        }

        switch (lowerEnv) {
            case "quote", "quotation" -> {
                String trimmed = inner.trim();
                if (!trimmed.isEmpty()) {
                    String inline = convertInline(trimmed).trim();
                    if (!inline.isEmpty()) {
                        currentHolder[0].blocks().add("<quote>" + inline + "</quote>");
                    }
                }
            }
            case "verse" -> {
                List<String> lines = splitVerseLines(inner);
                if (!lines.isEmpty()) {
                    StringBuilder lg = new StringBuilder("<lg type=\"stanza\">");
                    for (String line : lines) {
                        lg.append("<l>").append(convertInline(line).trim()).append("</l>");
                    }
                    lg.append("</lg>");
                    currentHolder[0].blocks().add(lg.toString());
                }
            }
            case "itemize", "enumerate" -> {
                String listType = "enumerate".equals(lowerEnv) ? "ordered" : "bulleted";
                List<String> items = splitListItems(inner);
                if (!items.isEmpty()) {
                    StringBuilder list = new StringBuilder("<list type=\"").append(listType).append("\">");
                    for (String item : items) {
                        String converted = convertInline(item).trim();
                        if (!converted.isEmpty()) {
                            list.append("<item>").append(converted).append("</item>");
                        }
                    }
                    list.append("</list>");
                    currentHolder[0].blocks().add(list.toString());
                }
            }
            case "tabular", "longtable" -> {
                String tableXml = parseTabular(inner);
                if (tableXml != null) {
                    currentHolder[0].blocks().add(tableXml);
                }
            }
            case "center", "table", "figure", "flushleft", "flushright" -> {
                // Unwrap wrapper environments (e.g. \begin{center}\begin{tabular}...)
                parseBodyBlocks(inner, activeLang, sections, currentHolder);
            }
            default -> {
                // Gracefully preserve text inside unknown prose environments
                parseBodyBlocks(inner, activeLang, sections, currentHolder);
            }
        }
    }

    private static void flushParagraph(StringBuilder paraBuf, String activeLang, SectionDraft current) {
        String raw = paraBuf.toString().trim();
        paraBuf.setLength(0);
        if (raw.isEmpty()) return;

        String inline = convertInline(raw).trim();
        if (inline.isEmpty()) return;

        if (activeLang != null && !activeLang.isBlank()) {
            current.blocks().add("<p xml:lang=\"" + escapeXml(activeLang) + "\">" + inline + "</p>");
        } else {
            current.blocks().add("<p>" + inline + "</p>");
        }
    }

    private static List<String> splitVerseLines(String inner) {
        // Split on LaTeX line breaks (\\) or explicit newlines
        String normalized = inner.replaceAll("\\\\\\\\\\*?(?:\\[[^\\]]*\\])?", "\n");
        List<String> out = new ArrayList<>();
        for (String line : normalized.split("\\n")) {
            String trimmed = line.trim();
            if (!trimmed.isEmpty()) out.add(trimmed);
        }
        return out;
    }

    private static List<String> splitListItems(String inner) {
        List<String> items = new ArrayList<>();
        String[] parts = inner.split("\\\\item(?:\\[[^\\]]*\\])?\\s*");
        for (int idx = 1; idx < parts.length; idx++) {
            String trimmed = parts[idx].trim();
            if (!trimmed.isEmpty()) items.add(trimmed);
        }
        return items;
    }

    private static String parseTabular(String inner) {
        String body = inner.trim();
        // Strip leading column specification {lll} or {|l|c|r|}
        if (body.startsWith("{")) {
            int close = findClosingBrace(body, 0);
            if (close > 0) {
                body = body.substring(close + 1).trim();
            }
        }

        // Remove toprule / bottomrule / hline; track midrule position for header detection
        body = body.replace("\\toprule", "").replace("\\bottomrule", "").replace("\\hline", "");
        String[] rawRows = body.split("\\\\\\\\\\*?(?:\\[[^\\]]*\\])?");

        List<List<String>> rows = new ArrayList<>();
        int headerRowIdx = -1;

        for (String rawRow : rawRows) {
            boolean followsMidrule = rawRow.contains("\\midrule");
            String cleanRow = rawRow.replace("\\midrule", "").trim();
            if (followsMidrule && !rows.isEmpty() && headerRowIdx < 0) {
                headerRowIdx = rows.size() - 1;
            }
            if (cleanRow.isEmpty()) continue;

            List<String> cells = splitUnescapedAmpersands(cleanRow);
            if (!cells.isEmpty()) {
                rows.add(cells);
            }
        }

        if (rows.isEmpty()) return null;

        StringBuilder table = new StringBuilder("<table>");
        for (int r = 0; r < rows.size(); r++) {
            table.append(r == headerRowIdx ? "<row role=\"label\">" : "<row>");
            for (String cell : rows.get(r)) {
                table.append("<cell>").append(convertInline(cell.trim()).trim()).append("</cell>");
            }
            table.append("</row>");
        }
        table.append("</table>");
        return table.toString();
    }

    private static List<String> splitUnescapedAmpersands(String row) {
        List<String> cells = new ArrayList<>();
        StringBuilder cur = new StringBuilder();
        int braceDepth = 0;
        for (int i = 0; i < row.length(); i++) {
            char c = row.charAt(i);
            if (c == '\\' && i + 1 < row.length()) {
                cur.append(c).append(row.charAt(i + 1));
                i++;
                continue;
            }
            if (c == '{') braceDepth++;
            else if (c == '}' && braceDepth > 0) braceDepth--;
            else if (c == '&' && braceDepth == 0) {
                cells.add(cur.toString());
                cur.setLength(0);
                continue;
            }
            cur.append(c);
        }
        cells.add(cur.toString());
        return cells;
    }

    // -------------------------------------------------------------------------
    // Inline LaTeX -> TEI P5 XML
    // -------------------------------------------------------------------------

    private static String convertInline(String input) {
        StringBuilder out = new StringBuilder();
        int len = input.length();
        int i = 0;

        while (i < len) {
            char c = input.charAt(i);

            // Gap shorthand from TeiPress export: [\ldots]
            if (input.startsWith("[\\ldots]", i)) {
                out.append("<gap reason=\"omitted\"/>");
                i += "[\\ldots]".length();
                continue;
            }

            // Double quotes ``...'' and dashes --- / --
            if (c == '`' && i + 1 < len && input.charAt(i + 1) == '`') {
                out.append("\u201C");
                i += 2;
                continue;
            }
            if (c == '\'' && i + 1 < len && input.charAt(i + 1) == '\'') {
                out.append("\u201D");
                i += 2;
                continue;
            }
            if (c == '-' && i + 2 < len && input.charAt(i + 1) == '-' && input.charAt(i + 2) == '-') {
                out.append("\u2014");
                i += 3;
                continue;
            }
            if (c == '-' && i + 1 < len && input.charAt(i + 1) == '-') {
                out.append("\u2013");
                i += 2;
                continue;
            }
            if (c == '~') {
                out.append(' ');
                i++;
                continue;
            }

            if (c == '\\') {
                // Explicit line break: \\
                if (i + 1 < len && input.charAt(i + 1) == '\\') {
                    out.append("<lb/>");
                    i += 2;
                    if (i < len && input.charAt(i) == '*') i++;
                    if (i < len && input.charAt(i) == '[') {
                        int closeBracket = input.indexOf(']', i);
                        if (closeBracket > i) i = closeBracket + 1;
                    }
                    while (i < len && (input.charAt(i) == ' ' || input.charAt(i) == '\t')) i++;
                    continue;
                }

                // Escaped special characters: \& \% \$ \# \_ \{ \}
                if (i + 1 < len && !Character.isLetter(input.charAt(i + 1))) {
                    char next = input.charAt(i + 1);
                    if (next == '&' || next == '%' || next == '$' || next == '#' || next == '_' || next == '{' || next == '}') {
                        out.append(escapeXml(String.valueOf(next)));
                    } else if (next == ' ' || next == ',') {
                        out.append(' ');
                    }
                    i += 2;
                    continue;
                }

                // Named command
                int nameStart = i + 1;
                int nameEnd = nameStart;
                while (nameEnd < len && Character.isLetter(input.charAt(nameEnd))) nameEnd++;
                String cmd = input.substring(nameStart, nameEnd);
                int cursor = nameEnd;
                if (cursor < len && input.charAt(cursor) == '*') cursor++;

                // Skip optional [bracket] argument
                if (cursor < len && input.charAt(cursor) == '[') {
                    int closeBracket = input.indexOf(']', cursor);
                    if (closeBracket > cursor) cursor = closeBracket + 1;
                }

                // Zero-arg symbol macros
                if ("ldots".equals(cmd) || "dots".equals(cmd)) {
                    out.append("\u2026");
                    i = consumeEmptyBraces(input, cursor);
                    continue;
                }
                if ("textbackslash".equals(cmd)) {
                    out.append("\\");
                    i = consumeEmptyBraces(input, cursor);
                    continue;
                }
                if ("textasciitilde".equals(cmd)) {
                    out.append("~");
                    i = consumeEmptyBraces(input, cursor);
                    continue;
                }
                if ("textasciicircum".equals(cmd)) {
                    out.append("^");
                    i = consumeEmptyBraces(input, cursor);
                    continue;
                }

                // Two-argument \foreignlanguage{lang}{text}
                if ("foreignlanguage".equals(cmd) && cursor < len && input.charAt(cursor) == '{') {
                    int close1 = findClosingBrace(input, cursor);
                    if (close1 > cursor && close1 + 1 < len && input.charAt(close1 + 1) == '{') {
                        int close2 = findClosingBrace(input, close1 + 1);
                        if (close2 > close1 + 1) {
                            String langRaw = input.substring(cursor + 1, close1).trim().toLowerCase(Locale.ROOT);
                            String bcp = POLYGLOSSIA_TO_BCP47.getOrDefault(langRaw, langRaw);
                            String inner = convertInline(input.substring(close1 + 2, close2));
                            out.append("<foreign xml:lang=\"").append(escapeXml(bcp)).append("\">")
                                .append(inner).append("</foreign>");
                            i = close2 + 1;
                            continue;
                        }
                    }
                }

                // Single-argument commands: \cmd{...}
                if (cursor < len && input.charAt(cursor) == '{') {
                    int close = findClosingBrace(input, cursor);
                    if (close > cursor) {
                        String arg = input.substring(cursor + 1, close);
                        i = close + 1;

                        // Drop non-prose metadata macros
                        if ("label".equals(cmd) || "index".equals(cmd) || "vspace".equals(cmd) || "hspace".equals(cmd)) {
                            continue;
                        }

                        if (TEXT_LANG_COMMANDS.containsKey(cmd)) {
                            String bcp = TEXT_LANG_COMMANDS.get(cmd);
                            out.append("<foreign xml:lang=\"").append(bcp).append("\">")
                                .append(convertInline(arg)).append("</foreign>");
                            continue;
                        }

                        switch (cmd) {
                            case "emph", "textit" -> out.append("<hi rend=\"italic\">").append(convertInline(arg)).append("</hi>");
                            case "textbf" -> out.append("<hi rend=\"bold\">").append(convertInline(arg)).append("</hi>");
                            case "uline", "underline" -> out.append("<hi rend=\"underline\">").append(convertInline(arg)).append("</hi>");
                            case "textsc" -> out.append("<hi rend=\"small-caps\">").append(convertInline(arg)).append("</hi>");
                            case "textsuperscript" -> out.append("<hi rend=\"superscript\">").append(convertInline(arg)).append("</hi>");
                            case "sout" -> out.append("<del>").append(convertInline(arg)).append("</del>");
                            case "footnote" -> out.append("<note place=\"foot\">").append(convertInline(arg).trim()).append("</note>");
                            case "marginpar" -> {
                                String trimmedArg = arg.trim();
                                Matcher pbMatch = Pattern.compile("^\\[p\\.\\s*([^\\]]+)\\]$").matcher(trimmedArg);
                                if (pbMatch.matches()) {
                                    String pageNum = pbMatch.group(1).trim();
                                    out.append("<pb n=\"").append(escapeXml(pageNum)).append("\"/>");
                                } else {
                                    out.append("<note place=\"margin\">").append(convertInline(trimmedArg)).append("</note>");
                                }
                            }
                            default -> out.append(convertInline(arg));
                        }
                        continue;
                    }
                }

                // Standalone unknown macro without braces: skip cleanly
                i = cursor;
                continue;
            }

            // Group braces without command: unwrap contents
            if (c == '{') {
                int close = findClosingBrace(input, i);
                if (close > i) {
                    out.append(convertInline(input.substring(i + 1, close)));
                    i = close + 1;
                    continue;
                }
            }

            // Collapse single internal newlines to a space (LaTeX soft line-wrapping)
            if (c == '\n') {
                if (out.length() > 0 && out.charAt(out.length() - 1) != ' ') {
                    out.append(' ');
                }
                i++;
                continue;
            }

            out.append(escapeXml(String.valueOf(c)));
            i++;
        }

        return out.toString().replaceAll(" {2,}", " ");
    }

    // -------------------------------------------------------------------------
    // Helpers
    // -------------------------------------------------------------------------

    private static String stripComments(String src) {
        StringBuilder out = new StringBuilder(src.length());
        String[] lines = src.split("\n", -1);
        for (int idx = 0; idx < lines.length; idx++) {
            String line = lines[idx];
            int commentAt = -1;
            for (int i = 0; i < line.length(); i++) {
                char c = line.charAt(i);
                if (c == '\\') {
                    i++;
                    continue;
                }
                if (c == '%') {
                    commentAt = i;
                    break;
                }
            }
            out.append(commentAt >= 0 ? line.substring(0, commentAt) : line);
            if (idx < lines.length - 1) out.append('\n');
        }
        return out.toString();
    }

    private static String extractPreambleCommand(String preamble, String cmdName) {
        String needle = "\\" + cmdName + "{";
        int idx = preamble.indexOf(needle);
        if (idx < 0) return null;
        int braceStart = idx + needle.length() - 1;
        int braceEnd = findClosingBrace(preamble, braceStart);
        if (braceEnd <= braceStart) return null;
        String raw = preamble.substring(braceStart + 1, braceEnd);
        return unescapePlainLatex(raw).trim();
    }

    private static String unescapePlainLatex(String str) {
        return str
            .replace("\\&", "&")
            .replace("\\%", "%")
            .replace("\\$", "$")
            .replace("\\#", "#")
            .replace("\\_", "_")
            .replace("\\{", "{")
            .replace("\\}", "}")
            .replace("\\textbackslash{}", "\\")
            .replace("\\textasciitilde{}", "~")
            .replace("\\textasciicircum{}", "^")
            .replace("``", "\u201C")
            .replace("''", "\u201D")
            .replace("---", "\u2014")
            .replace("--", "\u2013")
            .replaceAll("\\s+", " ");
    }

    private static String detectMainLanguage(String preamble) {
        Matcher m = SET_MAIN_LANG.matcher(preamble);
        if (!m.find()) return "";
        String raw = m.group(1).trim().toLowerCase(Locale.ROOT);
        String bcp = POLYGLOSSIA_TO_BCP47.getOrDefault(raw, "");
        return TeiConversionService.isRtlLang(bcp) ? bcp : "";
    }

    private static int findClosingBrace(String s, int openBraceIdx) {
        int depth = 0;
        for (int i = openBraceIdx; i < s.length(); i++) {
            char c = s.charAt(i);
            if (c == '\\' && i + 1 < s.length()) {
                i++;
                continue;
            }
            if (c == '{') depth++;
            else if (c == '}') {
                depth--;
                if (depth == 0) return i;
            }
        }
        return -1;
    }

    private static int findMatchingEndEnv(String text, int startIdx, String envName) {
        String openToken = "\\begin{" + envName + "}";
        String closeToken = "\\end{" + envName + "}";
        int depth = 1;
        int pos = startIdx;
        while (pos < text.length()) {
            int nextOpen = text.indexOf(openToken, pos);
            int nextClose = text.indexOf(closeToken, pos);
            if (nextClose < 0) return -1;
            if (nextOpen >= 0 && nextOpen < nextClose) {
                depth++;
                pos = nextOpen + openToken.length();
            } else {
                depth--;
                if (depth == 0) return nextClose;
                pos = nextClose + closeToken.length();
            }
        }
        return -1;
    }

    private record CmdMatch(String name, String arg, int nextIndex) {}

    private static CmdMatch matchCommandWithBraceArg(String text, int pos, List<String> names) {
        for (String name : names) {
            String prefix = "\\" + name;
            if (!text.startsWith(prefix, pos)) continue;
            int cursor = pos + prefix.length();
            if (cursor < text.length() && Character.isLetter(text.charAt(cursor))) continue;
            if (cursor < text.length() && text.charAt(cursor) == '*') cursor++;
            if (cursor < text.length() && text.charAt(cursor) == '[') {
                int closeB = text.indexOf(']', cursor);
                if (closeB > cursor) cursor = closeB + 1;
            }
            if (cursor < text.length() && text.charAt(cursor) == '{') {
                int close = findClosingBrace(text, cursor);
                if (close > cursor) {
                    return new CmdMatch(name, text.substring(cursor + 1, close), close + 1);
                }
            }
        }
        return null;
    }

    private static CmdMatch matchStandaloneCommand(String text, int pos, List<String> names) {
        for (String name : names) {
            String prefix = "\\" + name;
            if (!text.startsWith(prefix, pos)) continue;
            int cursor = pos + prefix.length();
            if (cursor < text.length() && Character.isLetter(text.charAt(cursor))) continue;
            return new CmdMatch(name, "", cursor);
        }
        return null;
    }

    private static int consumeEmptyBraces(String s, int cursor) {
        if (cursor + 1 < s.length() && s.charAt(cursor) == '{' && s.charAt(cursor + 1) == '}') {
            return cursor + 2;
        }
        return cursor;
    }

    private static String assembleTei(
        String title,
        String author,
        String mainLang,
        String sourceDesc,
        List<SectionDraft> sections
    ) {
        StringBuilder sb = new StringBuilder();
        sb.append("<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n");
        sb.append("<TEI xmlns=\"").append(TEI_NS).append("\">\n");
        sb.append("  <teiHeader>\n");
        sb.append("    <fileDesc>\n");
        sb.append("      <titleStmt>\n");
        sb.append("        <title>").append(escapeXml(title.isBlank() ? "Untitled" : title)).append("</title>\n");
        if (author != null && !author.isBlank()) {
            sb.append("        <author>").append(escapeXml(author)).append("</author>\n");
        }
        sb.append("      </titleStmt>\n");
        sb.append("      <publicationStmt>\n");
        sb.append("        <p>Unpublished</p>\n");
        sb.append("      </publicationStmt>\n");
        sb.append("      <sourceDesc>\n");
        sb.append("        <p>").append(escapeXml(sourceDesc)).append("</p>\n");
        sb.append("      </sourceDesc>\n");
        sb.append("    </fileDesc>\n");
        if (!mainLang.isBlank()) {
            sb.append("    <profileDesc>\n");
            sb.append("      <langUsage>\n");
            sb.append("        <language ident=\"").append(escapeXml(mainLang)).append("\">")
                .append(escapeXml(langDisplayName(mainLang)))
                .append("</language>\n");
            sb.append("      </langUsage>\n");
            sb.append("    </profileDesc>\n");
        }
        sb.append("  </teiHeader>\n");
        if (!mainLang.isBlank()) {
            sb.append("  <text xml:lang=\"").append(escapeXml(mainLang)).append("\">\n");
        } else {
            sb.append("  <text>\n");
        }
        sb.append("    <body>\n");

        for (SectionDraft section : sections) {
            sb.append("      <div type=\"section\">\n");
            if (section.head() != null && !section.head().isBlank()) {
                sb.append("        <head>").append(section.head()).append("</head>\n");
            }
            if (section.blocks().isEmpty()) {
                sb.append("        <p></p>\n");
            } else {
                for (String block : section.blocks()) {
                    sb.append("        ").append(block).append("\n");
                }
            }
            sb.append("      </div>\n");
        }

        sb.append("    </body>\n");
        sb.append("  </text>\n");
        sb.append("</TEI>\n");
        return sb.toString();
    }

    private static String langDisplayName(String code) {
        return switch (code) {
            case "he" -> "Hebrew";
            case "ar" -> "Arabic";
            case "syr" -> "Syriac / Aramaic";
            case "arc" -> "Imperial Aramaic";
            case "fa" -> "Persian";
            case "ur" -> "Urdu";
            case "yi" -> "Yiddish";
            default -> code;
        };
    }

    private static String stripExtension(String fileName) {
        int slash = Math.max(fileName.lastIndexOf('/'), fileName.lastIndexOf('\\'));
        String base = slash >= 0 ? fileName.substring(slash + 1) : fileName;
        int dot = base.lastIndexOf('.');
        String stem = dot > 0 ? base.substring(0, dot) : base;
        return stem.isBlank() ? "imported" : stem;
    }

    private static String escapeXml(String str) {
        if (str == null) return "";
        return str
            .replace("&", "&amp;")
            .replace("<", "&lt;")
            .replace(">", "&gt;")
            .replace("\"", "&quot;");
    }
}
