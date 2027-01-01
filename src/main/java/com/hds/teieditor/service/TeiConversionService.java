package com.hds.teieditor.service;

import com.hds.teieditor.dto.ExportRequest;
import com.hds.teieditor.dto.ExportResponse;
import com.hds.teieditor.dto.IiifManifestPage;
import com.hds.teieditor.dto.IiifManifestResponse;
import com.hds.teieditor.dto.ImportRequest;
import com.hds.teieditor.dto.ImportResponse;
import org.springframework.stereotype.Service;
import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.Node;
import org.w3c.dom.NodeList;
import org.xml.sax.InputSource;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import javax.xml.XMLConstants;
import javax.xml.parsers.DocumentBuilder;
import javax.xml.parsers.DocumentBuilderFactory;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

@Service
public class TeiConversionService {

    private static final String TEI_NS = "http://www.tei-c.org/ns/1.0";
    private static final int MAX_DOCX_BYTES = 15 * 1024 * 1024;
    private static final int MAX_MANIFEST_BYTES = 5 * 1024 * 1024;

    private static final Pattern MD_HEADING = Pattern.compile("^(#{1,6})\\s+(.+?)\\s*#*$");
    private static final Pattern MD_UL = Pattern.compile("^[-*+]\\s+(.+)$");
    private static final Pattern MD_OL = Pattern.compile("^\\d+[.)]\\s+(.+)$");
    private static final Pattern MD_INLINE = Pattern.compile(
        "\\*\\*(.+?)\\*\\*|__(.+?)__|\\*(.+?)\\*|_(.+?)_|`([^`]+)`"
    );

    private final ObjectMapper objectMapper;
    private final HttpClient httpClient;

    public TeiConversionService(ObjectMapper objectMapper) {
        this.objectMapper = objectMapper;
        this.httpClient = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(10))
            .followRedirects(HttpClient.Redirect.NORMAL)
            .build();
    }

    // -------------------------------------------------------------------------
    // IMPORT: .txt / .md / .docx -> TEI P5 XML
    // -------------------------------------------------------------------------

    public ImportResponse importToTei(ImportRequest request) {
        String fileName = request.fileName().trim();
        String lower = fileName.toLowerCase(Locale.ROOT);
        String baseTitle = stripExtension(fileName);
        String suggestedFileName = baseTitle + ".tei.xml";

        if (lower.endsWith(".zip")) {
            if (request.base64Content() == null || request.base64Content().isBlank()) {
                throw new IllegalArgumentException("ZIP import requires base64Content.");
            }
            byte[] bytes;
            try {
                bytes = Base64.getDecoder().decode(request.base64Content().trim());
            } catch (IllegalArgumentException ex) {
                throw new IllegalArgumentException("Invalid base64 payload for ZIP import.");
            }
            return AltoPageImportParser.importZipArchive(bytes, fileName);
        }

        if (lower.endsWith(".docx")) {
            if (request.base64Content() == null || request.base64Content().isBlank()) {
                throw new IllegalArgumentException("DOCX import requires base64Content.");
            }
            byte[] bytes;
            try {
                bytes = Base64.getDecoder().decode(request.base64Content().trim());
            } catch (IllegalArgumentException ex) {
                throw new IllegalArgumentException("Invalid base64 payload for DOCX import.");
            }
            if (bytes.length > MAX_DOCX_BYTES) {
                throw new IllegalArgumentException("DOCX file exceeds 15 MB import limit.");
            }
            String teiXml = importDocxBytes(bytes, baseTitle, fileName);
            return new ImportResponse(teiXml, suggestedFileName, "docx");
        }

        String text = request.content();
        if (text == null) {
            throw new IllegalArgumentException("Text, Markdown, or XML import requires content.");
        }

        if (lower.endsWith(".xml")) {
            return AltoPageImportParser.importSingleXml(text, fileName);
        }

        if (lower.endsWith(".tex") || lower.endsWith(".latex")) {
            return LatexImportParser.importLatex(text, fileName);
        }

        if (lower.endsWith(".md") || lower.endsWith(".markdown")) {
            String teiXml = importMarkdown(text, baseTitle, fileName);
            return new ImportResponse(teiXml, suggestedFileName, "markdown");
        }

        String teiXml = importPlainText(text, baseTitle, fileName);
        return new ImportResponse(teiXml, suggestedFileName, "text");
    }

    private String importPlainText(String rawText, String title, String fileName) {
        String normalized = rawText.replace("\r\n", "\n").replace("\r", "\n").trim();
        List<String> blocks = new ArrayList<>();

        if (!normalized.isEmpty()) {
            String[] paragraphs = normalized.split("\\n\\s*\\n+");
            for (String para : paragraphs) {
                String trimmed = para.trim();
                if (trimmed.isEmpty()) continue;
                String[] lines = trimmed.split("\\n");
                StringBuilder p = new StringBuilder("<p>");
                for (int i = 0; i < lines.length; i++) {
                    if (i > 0) p.append("<lb/>");
                    p.append(escapeXml(lines[i].trim()));
                }
                p.append("</p>");
                blocks.add(p.toString());
            }
        }

        if (blocks.isEmpty()) {
            blocks.add("<p></p>");
        }

        List<SectionDraft> sections = List.of(new SectionDraft(null, blocks));
        return assembleTeiDocument(title, null, "Imported from plain text (" + fileName + ")", sections);
    }

    private String importMarkdown(String rawMarkdown, String fallbackTitle, String fileName) {
        String normalized = rawMarkdown.replace("\r\n", "\n").replace("\r", "\n");
        String title = fallbackTitle;
        String author = null;

        // Strip optional YAML frontmatter
        if (normalized.startsWith("---\n")) {
            int endIdx = normalized.indexOf("\n---\n", 4);
            if (endIdx > 0) {
                String fm = normalized.substring(4, endIdx);
                for (String fmLine : fm.split("\n")) {
                    int colon = fmLine.indexOf(':');
                    if (colon <= 0) continue;
                    String key = fmLine.substring(0, colon).trim().toLowerCase(Locale.ROOT);
                    String val = fmLine.substring(colon + 1).trim().replaceAll("^[\"']|[\"']$", "");
                    if (key.equals("title") && !val.isEmpty()) title = val;
                    if (key.equals("author") && !val.isEmpty()) author = val;
                }
                normalized = normalized.substring(endIdx + 5);
            }
        }

        String[] lines = normalized.split("\n", -1);
        List<SectionDraft> sections = new ArrayList<>();
        SectionDraft current = new SectionDraft(null, new ArrayList<>());

        StringBuilder paraBuf = new StringBuilder();
        StringBuilder quoteBuf = new StringBuilder();
        List<String> listItems = new ArrayList<>();
        String listType = null;

        for (String rawLine : lines) {
            String trimmed = rawLine.trim();

            if (trimmed.isEmpty()) {
                flushParagraph(paraBuf, current.blocks);
                flushQuote(quoteBuf, current.blocks);
                flushList(listItems, listType, current.blocks);
                listType = null;
                continue;
            }

            Matcher headingMatcher = MD_HEADING.matcher(trimmed);
            if (headingMatcher.matches()) {
                flushParagraph(paraBuf, current.blocks);
                flushQuote(quoteBuf, current.blocks);
                flushList(listItems, listType, current.blocks);
                listType = null;

                String headText = headingMatcher.group(2).trim();
                if (current.head != null || !current.blocks.isEmpty()) {
                    sections.add(current);
                }
                current = new SectionDraft(formatMarkdownInline(headText), new ArrayList<>());
                continue;
            }

            if (trimmed.startsWith(">")) {
                flushParagraph(paraBuf, current.blocks);
                flushList(listItems, listType, current.blocks);
                listType = null;
                String qText = trimmed.replaceFirst("^>\\s?", "");
                if (quoteBuf.length() > 0) quoteBuf.append(' ');
                quoteBuf.append(qText);
                continue;
            }

            Matcher ulMatcher = MD_UL.matcher(trimmed);
            if (ulMatcher.matches()) {
                flushParagraph(paraBuf, current.blocks);
                flushQuote(quoteBuf, current.blocks);
                if (listType != null && !listType.equals("bulleted")) {
                    flushList(listItems, listType, current.blocks);
                }
                listType = "bulleted";
                listItems.add(formatMarkdownInline(ulMatcher.group(1).trim()));
                continue;
            }

            Matcher olMatcher = MD_OL.matcher(trimmed);
            if (olMatcher.matches()) {
                flushParagraph(paraBuf, current.blocks);
                flushQuote(quoteBuf, current.blocks);
                if (listType != null && !listType.equals("ordered")) {
                    flushList(listItems, listType, current.blocks);
                }
                listType = "ordered";
                listItems.add(formatMarkdownInline(olMatcher.group(1).trim()));
                continue;
            }

            // Regular prose line
            flushQuote(quoteBuf, current.blocks);
            flushList(listItems, listType, current.blocks);
            listType = null;
            if (paraBuf.length() > 0) paraBuf.append(' ');
            paraBuf.append(trimmed);
        }

        flushParagraph(paraBuf, current.blocks);
        flushQuote(quoteBuf, current.blocks);
        flushList(listItems, listType, current.blocks);
        if (current.head != null || !current.blocks.isEmpty() || sections.isEmpty()) {
            sections.add(current);
        }

        return assembleTeiDocument(title, author, "Imported from Markdown (" + fileName + ")", sections);
    }

    private String importDocxBytes(byte[] docxBytes, String title, String fileName) {
        byte[] documentXmlBytes = extractDocxDocumentXml(docxBytes);
        if (documentXmlBytes == null) {
            throw new IllegalArgumentException("Invalid DOCX archive: word/document.xml not found.");
        }

        Document doc = parseXmlSecure(new ByteArrayInputStream(documentXmlBytes));
        NodeList bodies = doc.getElementsByTagNameNS("*", "body");
        if (bodies.getLength() == 0) {
            throw new IllegalArgumentException("Invalid DOCX document: missing w:body element.");
        }

        Element body = (Element) bodies.item(0);
        List<SectionDraft> sections = new ArrayList<>();
        SectionDraft current = new SectionDraft(null, new ArrayList<>());
        List<String> pendingListItems = new ArrayList<>();

        NodeList children = body.getChildNodes();
        for (int i = 0; i < children.getLength(); i++) {
            Node child = children.item(i);
            if (child.getNodeType() != Node.ELEMENT_NODE) continue;
            Element el = (Element) child;
            String local = localName(el);

            if ("p".equals(local)) {
                String inlineTei = extractDocxParagraphInline(el);
                if (inlineTei.isBlank()) continue;

                if (isDocxHeading(el)) {
                    flushList(pendingListItems, "bulleted", current.blocks);
                    if (current.head != null || !current.blocks.isEmpty()) {
                        sections.add(current);
                    }
                    current = new SectionDraft(inlineTei, new ArrayList<>());
                } else if (isDocxListItem(el)) {
                    pendingListItems.add(inlineTei);
                } else {
                    flushList(pendingListItems, "bulleted", current.blocks);
                    current.blocks.add("<p>" + inlineTei + "</p>");
                }
            } else if ("tbl".equals(local)) {
                flushList(pendingListItems, "bulleted", current.blocks);
                String tableTei = extractDocxTable(el);
                if (!tableTei.isEmpty()) {
                    current.blocks.add(tableTei);
                }
            }
        }

        flushList(pendingListItems, "bulleted", current.blocks);
        if (current.head != null || !current.blocks.isEmpty() || sections.isEmpty()) {
            sections.add(current);
        }

        return assembleTeiDocument(title, null, "Imported from Microsoft Word (" + fileName + ")", sections);
    }

    private byte[] extractDocxDocumentXml(byte[] docxBytes) {
        try (ZipInputStream zis = new ZipInputStream(new ByteArrayInputStream(docxBytes))) {
            ZipEntry entry;
            while ((entry = zis.getNextEntry()) != null) {
                if ("word/document.xml".equalsIgnoreCase(entry.getName())) {
                    ByteArrayOutputStream out = new ByteArrayOutputStream();
                    byte[] buf = new byte[8192];
                    int total = 0;
                    int read;
                    while ((read = zis.read(buf)) != -1) {
                        total += read;
                        if (total > MAX_DOCX_BYTES) {
                            throw new IllegalArgumentException("DOCX document XML exceeds safe size limit.");
                        }
                        out.write(buf, 0, read);
                    }
                    return out.toByteArray();
                }
            }
            return null;
        } catch (IOException ex) {
            throw new IllegalArgumentException("Could not read DOCX archive: " + ex.getMessage());
        }
    }

    private boolean isDocxHeading(Element pEl) {
        Element pPr = firstChildByLocalName(pEl, "pPr");
        if (pPr == null) return false;
        Element pStyle = firstChildByLocalName(pPr, "pStyle");
        if (pStyle == null) return false;
        String val = getAttrByLocalName(pStyle, "val");
        if (val == null) return false;
        String lower = val.toLowerCase(Locale.ROOT);
        return lower.startsWith("heading") || lower.equals("title") || lower.equals("subtitle");
    }

    private boolean isDocxListItem(Element pEl) {
        Element pPr = firstChildByLocalName(pEl, "pPr");
        return pPr != null && firstChildByLocalName(pPr, "numPr") != null;
    }

    private String extractDocxParagraphInline(Element pEl) {
        StringBuilder sb = new StringBuilder();
        NodeList children = pEl.getChildNodes();
        for (int i = 0; i < children.getLength(); i++) {
            Node child = children.item(i);
            if (child.getNodeType() != Node.ELEMENT_NODE) continue;
            Element el = (Element) child;
            String local = localName(el);
            if ("r".equals(local)) {
                sb.append(extractDocxRun(el));
            } else if ("hyperlink".equals(local)) {
                sb.append(extractDocxParagraphInline(el));
            }
        }
        return sb.toString().trim();
    }

    private String extractDocxRun(Element rEl) {
        Element rPr = firstChildByLocalName(rEl, "rPr");
        boolean bold = isDocxToggleOn(rPr, "b");
        boolean italic = isDocxToggleOn(rPr, "i");

        StringBuilder content = new StringBuilder();
        NodeList children = rEl.getChildNodes();
        for (int i = 0; i < children.getLength(); i++) {
            Node child = children.item(i);
            if (child.getNodeType() != Node.ELEMENT_NODE) continue;
            String local = localName((Element) child);
            if ("t".equals(local)) {
                content.append(escapeXml(child.getTextContent()));
            } else if ("br".equals(local) || "cr".equals(local)) {
                content.append("<lb/>");
            } else if ("tab".equals(local)) {
                content.append(" ");
            }
        }

        if (content.isEmpty()) return "";
        String wrapped = content.toString();
        if (italic) wrapped = "<hi rend=\"italic\">" + wrapped + "</hi>";
        if (bold) wrapped = "<hi rend=\"bold\">" + wrapped + "</hi>";
        return wrapped;
    }

    private boolean isDocxToggleOn(Element rPr, String name) {
        if (rPr == null) return false;
        Element flag = firstChildByLocalName(rPr, name);
        if (flag == null) return false;
        String val = getAttrByLocalName(flag, "val");
        return val == null || (!val.equalsIgnoreCase("false") && !val.equals("0"));
    }

    private String extractDocxTable(Element tblEl) {
        List<String> rows = new ArrayList<>();
        NodeList children = tblEl.getChildNodes();
        for (int i = 0; i < children.getLength(); i++) {
            Node child = children.item(i);
            if (child.getNodeType() != Node.ELEMENT_NODE) continue;
            Element el = (Element) child;
            if (!"tr".equals(localName(el))) continue;

            Element trPr = firstChildByLocalName(el, "trPr");
            boolean isHeader = trPr != null && firstChildByLocalName(trPr, "tblHeader") != null;

            List<String> cells = new ArrayList<>();
            NodeList trKids = el.getChildNodes();
            for (int c = 0; c < trKids.getLength(); c++) {
                Node cellNode = trKids.item(c);
                if (cellNode.getNodeType() != Node.ELEMENT_NODE) continue;
                Element tc = (Element) cellNode;
                if (!"tc".equals(localName(tc))) continue;

                StringBuilder cellText = new StringBuilder();
                NodeList tcKids = tc.getChildNodes();
                for (int p = 0; p < tcKids.getLength(); p++) {
                    Node pNode = tcKids.item(p);
                    if (pNode.getNodeType() != Node.ELEMENT_NODE) continue;
                    if ("p".equals(localName((Element) pNode))) {
                        String inline = extractDocxParagraphInline((Element) pNode);
                        if (!inline.isEmpty()) {
                            if (cellText.length() > 0) cellText.append("<lb/>");
                            cellText.append(inline);
                        }
                    }
                }
                cells.add("          <cell>" + cellText + "</cell>");
            }

            if (!cells.isEmpty()) {
                String rowOpen = isHeader ? "        <row role=\"label\">\n" : "        <row>\n";
                rows.add(rowOpen + String.join("\n", cells) + "\n        </row>");
            }
        }

        if (rows.isEmpty()) return "";
        return "<table>\n" + String.join("\n", rows) + "\n      </table>";
    }

    private record SectionDraft(String head, List<String> blocks) {}

    private void flushParagraph(StringBuilder buf, List<String> blocks) {
        if (buf.isEmpty()) return;
        blocks.add("<p>" + formatMarkdownInline(buf.toString().trim()) + "</p>");
        buf.setLength(0);
    }

    private void flushQuote(StringBuilder buf, List<String> blocks) {
        if (buf.isEmpty()) return;
        blocks.add("<quote>" + formatMarkdownInline(buf.toString().trim()) + "</quote>");
        buf.setLength(0);
    }

    private void flushList(List<String> items, String type, List<String> blocks) {
        if (items.isEmpty()) return;
        String listType = type != null ? type : "bulleted";
        StringBuilder sb = new StringBuilder("<list type=\"" + listType + "\">\n");
        for (String item : items) {
            sb.append("          <item>").append(item).append("</item>\n");
        }
        sb.append("        </list>");
        blocks.add(sb.toString());
        items.clear();
    }

    private String formatMarkdownInline(String input) {
        Matcher m = MD_INLINE.matcher(input);
        StringBuilder sb = new StringBuilder();
        int last = 0;
        while (m.find()) {
            sb.append(escapeXml(input.substring(last, m.start())));
            if (m.group(1) != null || m.group(2) != null) {
                String text = m.group(1) != null ? m.group(1) : m.group(2);
                sb.append("<hi rend=\"bold\">").append(escapeXml(text)).append("</hi>");
            } else if (m.group(3) != null || m.group(4) != null) {
                String text = m.group(3) != null ? m.group(3) : m.group(4);
                sb.append("<hi rend=\"italic\">").append(escapeXml(text)).append("</hi>");
            } else if (m.group(5) != null) {
                sb.append("<term>").append(escapeXml(m.group(5))).append("</term>");
            }
            last = m.end();
        }
        sb.append(escapeXml(input.substring(last)));
        return sb.toString();
    }

    private String assembleTeiDocument(
        String title,
        String author,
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
        sb.append("  </teiHeader>\n");
        sb.append("  <text>\n");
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

    // -------------------------------------------------------------------------
    // EXPORT: TEI P5 XML -> Reading View HTML / Markdown / LaTeX
    // -------------------------------------------------------------------------

    public ExportResponse exportFromTei(ExportRequest request) {
        Document doc = parseXmlSecure(new ByteArrayInputStream(request.xml().getBytes(StandardCharsets.UTF_8)));
        TeiMetadata meta = extractMetadata(doc);
        Element body = findFirstElement(doc, "body");
        if (body == null) {
            throw new IllegalArgumentException("TEI document is missing a <body> element.");
        }

        String format = request.format().trim().toLowerCase(Locale.ROOT);
        return switch (format) {
            case "html", "reading", "print" -> new ExportResponse(
                exportHtml(doc, meta, body),
                "text/html;charset=UTF-8",
                ".html"
            );
            case "markdown", "md" -> new ExportResponse(
                exportMarkdown(meta, body),
                "text/markdown;charset=UTF-8",
                ".md"
            );
            case "latex", "tex" -> new ExportResponse(
                exportLatex(doc, meta, body),
                "application/x-tex;charset=UTF-8",
                ".tex"
            );
            default -> throw new IllegalArgumentException("Unsupported export format: " + request.format());
        };
    }

    private record TeiMetadata(
        String title,
        String author,
        String editor,
        String publicationStmt,
        String sourceDesc,
        List<String> persons,
        List<String> places,
        List<String> orgs
    ) {}

    private TeiMetadata extractMetadata(Document doc) {
        Element header = findFirstElement(doc, "teiHeader");
        String title = "Untitled";
        String author = "";
        String editor = "";
        String pub = "";
        String source = "";
        List<String> persons = new ArrayList<>();
        List<String> places = new ArrayList<>();
        List<String> orgs = new ArrayList<>();

        if (header != null) {
            Element titleStmt = findFirstDescendant(header, "titleStmt");
            if (titleStmt != null) {
                title = textOfFirst(titleStmt, "title", "Untitled");
                author = textOfFirst(titleStmt, "author", "");
                editor = textOfFirst(titleStmt, "editor", "");
            }
            Element pubEl = findFirstDescendant(header, "publicationStmt");
            if (pubEl != null) pub = pubEl.getTextContent().trim().replaceAll("\\s+", " ");
            Element srcEl = findFirstDescendant(header, "sourceDesc");
            if (srcEl != null) source = srcEl.getTextContent().trim().replaceAll("\\s+", " ");

            collectAuthorityLabels(header, "person", "persName", persons);
            collectAuthorityLabels(header, "place", "placeName", places);
            collectAuthorityLabels(header, "org", "orgName", orgs);
        }

        return new TeiMetadata(title, author, editor, pub, source, persons, places, orgs);
    }

    private void collectAuthorityLabels(Element root, String itemTag, String nameTag, List<String> target) {
        NodeList nodes = root.getElementsByTagNameNS("*", itemTag);
        for (int i = 0; i < nodes.getLength(); i++) {
            Element item = (Element) nodes.item(i);
            String id = getAttrByLocalName(item, "id");
            String name = textOfFirst(item, nameTag, id != null ? id : "");
            String note = textOfFirst(item, "note", "");
            if (!name.isBlank()) {
                String label = name;
                if (id != null && !id.isBlank()) label += " (#" + id + ")";
                if (!note.isBlank()) label += " — " + note;
                target.add(label);
            }
        }
    }

    // --- HTML Reading View & Print CSS ---

    private String exportHtml(Document doc, TeiMetadata meta, Element body) {
        List<String> footnotes = new ArrayList<>();
        StringBuilder bodyHtml = new StringBuilder();
        renderHtmlChildren(body, bodyHtml, footnotes, 1);

        String docLang = detectDocumentLang(doc);
        String bodyText = body.getTextContent();
        boolean isDocRtl = isRtlLang(docLang) || (docLang.isBlank() && isPredominantlyRtl(bodyText));
        String htmlLang = docLang.isBlank() ? "en" : docLang;
        String htmlDirAttr = isDocRtl ? " dir=\"rtl\"" : "";

        StringBuilder sb = new StringBuilder();
        sb.append("<!doctype html>\n<html lang=\"").append(escapeXml(htmlLang)).append("\"").append(htmlDirAttr).append(">\n<head>\n");
        sb.append("  <meta charset=\"UTF-8\" />\n");
        sb.append("  <title>").append(escapeXml(meta.title())).append("</title>\n");
        sb.append("""
              <style>
                :root { color-scheme: light; }
                body {
                  font-family: "Source Serif 4", Georgia, "Times New Roman", serif;
                  color: #1f1b18;
                  background: #faf7f0;
                  max-width: 72ch;
                  margin: 2.5rem auto;
                  padding: 0 1.5rem 4rem;
                  line-height: 1.75;
                  font-size: 18px;
                }
                header.edition-header {
                  border-bottom: 2px solid #c9bda6;
                  padding-bottom: 1.25rem;
                  margin-bottom: 2rem;
                }
                h1.edition-title { margin: 0 0 0.4rem; font-size: 2rem; line-height: 1.25; }
                .edition-meta { color: #5c5349; font-size: 0.92rem; margin: 0.2rem 0; }
                section.tei-div { margin-bottom: 2rem; }
                h2, h3, h4 { margin: 1.6rem 0 0.7rem; line-height: 1.3; }
                blockquote {
                  margin-block: 1.2rem;
                  margin-inline: 1.5rem 0;
                  padding: 0.5rem 1rem;
                  border-inline-start: 3px solid #8c4a1c;
                  font-style: italic;
                  background: rgba(140, 74, 28, 0.05);
                }
                .tei-lg { margin-block: 1.1rem; margin-inline: 1.5rem 0; }
                .tei-l { display: block; }
                .tei-sp { margin: 1.1rem 0; }
                .tei-speaker {
                  font-family: system-ui, sans-serif;
                  font-size: 0.82rem;
                  font-weight: 700;
                  letter-spacing: 0.08em;
                  text-transform: uppercase;
                  color: #4a4239;
                  margin-bottom: 0.2rem;
                }
                table { width: 100%; border-collapse: collapse; margin: 1.25rem 0; font-size: 0.95rem; }
                th, td { border: 1px solid #bfb29c; padding: 6px 10px; text-align: start; vertical-align: top; }
                th { background: #ebe4d5; font-weight: 700; }
                .tei-foreign { unicode-bidi: isolate; }
                .tei-foreign[dir="rtl"] { font-style: normal; }
                .tei-add { text-decoration: underline; text-decoration-color: #007959; background: rgba(0, 158, 115, 0.1); padding: 0 2px; }
                .tei-del { text-decoration: line-through; color: #8c3500; }
                .tei-unclear { border-bottom: 1.5px dotted #9e3b76; }
                .tei-gap { font-family: monospace; font-size: 0.82em; color: #7a5200; background: rgba(230, 159, 0, 0.15); padding: 1px 4px; border-radius: 3px; unicode-bidi: isolate; }
                .tei-choice { border-bottom: 1px dashed #0072B2; cursor: help; unicode-bidi: isolate; }
                .tei-choice-orig { font-size: 0.82em; color: #665c50; }
                .tei-pb { display: inline-block; font-family: monospace; font-size: 0.72em; color: #6b6156; border: 1px solid #c9bda6; padding: 0 4px; margin: 0 4px; border-radius: 3px; unicode-bidi: isolate; }
                .tei-fn-ref { font-size: 0.75em; vertical-align: super; text-decoration: none; color: #8c4a1c; font-weight: 700; unicode-bidi: isolate; }
                footer.edition-notes, section.edition-entities {
                  margin-top: 2.5rem;
                  padding-top: 1rem;
                  border-top: 1px solid #c9bda6;
                  font-size: 0.9rem;
                }
                @media print {
                  body { background: #fff; color: #000; margin: 0; max-width: none; font-size: 11.5pt; }
                  .tei-pb { page-break-before: auto; }
                  h2, h3 { page-break-after: avoid; }
                }
              </style>
            </head>
            <body>
            """);

        sb.append("  <header class=\"edition-header\">\n");
        sb.append("    <h1 class=\"edition-title\">").append(escapeXml(meta.title())).append("</h1>\n");
        if (!meta.author().isBlank()) {
            sb.append("    <p class=\"edition-meta\"><strong>Author:</strong> ").append(escapeXml(meta.author())).append("</p>\n");
        }
        if (!meta.editor().isBlank()) {
            sb.append("    <p class=\"edition-meta\"><strong>Editor:</strong> ").append(escapeXml(meta.editor())).append("</p>\n");
        }
        if (!meta.publicationStmt().isBlank()) {
            sb.append("    <p class=\"edition-meta\"><strong>Publication:</strong> ").append(escapeXml(meta.publicationStmt())).append("</p>\n");
        }
        if (!meta.sourceDesc().isBlank()) {
            sb.append("    <p class=\"edition-meta\"><strong>Source:</strong> ").append(escapeXml(meta.sourceDesc())).append("</p>\n");
        }
        sb.append("  </header>\n");

        sb.append("  <main>\n").append(bodyHtml).append("  </main>\n");

        if (!footnotes.isEmpty()) {
            sb.append("  <footer class=\"edition-notes\">\n    <h2>Editorial Notes</h2>\n    <ol>\n");
            for (int i = 0; i < footnotes.size(); i++) {
                sb.append("      <li id=\"fn-").append(i + 1).append("\">").append(footnotes.get(i)).append("</li>\n");
            }
            sb.append("    </ol>\n  </footer>\n");
        }

        if (!meta.persons().isEmpty() || !meta.places().isEmpty() || !meta.orgs().isEmpty()) {
            sb.append("  <section class=\"edition-entities\">\n    <h2>Index of Entities</h2>\n");
            appendHtmlEntityList(sb, "Persons", meta.persons());
            appendHtmlEntityList(sb, "Places", meta.places());
            appendHtmlEntityList(sb, "Organizations", meta.orgs());
            sb.append("  </section>\n");
        }

        sb.append("</body>\n</html>\n");
        return sb.toString();
    }

    private void appendHtmlEntityList(StringBuilder sb, String heading, List<String> items) {
        if (items.isEmpty()) return;
        sb.append("    <h3>").append(heading).append("</h3>\n    <ul>\n");
        for (String item : items) {
            sb.append("      <li>").append(escapeXml(item)).append("</li>\n");
        }
        sb.append("    </ul>\n");
    }

    private void renderHtmlChildren(Element parent, StringBuilder out, List<String> footnotes, int divDepth) {
        NodeList children = parent.getChildNodes();
        for (int i = 0; i < children.getLength(); i++) {
            Node child = children.item(i);
            if (child.getNodeType() == Node.TEXT_NODE) {
                out.append(escapeXml(child.getNodeValue()));
                continue;
            }
            if (child.getNodeType() != Node.ELEMENT_NODE) continue;
            Element el = (Element) child;
            String tag = localName(el);

            switch (tag) {
                case "div" -> {
                    out.append("<section class=\"tei-div\"").append(htmlLangDirAttrs(el, false)).append(">\n");
                    renderHtmlChildren(el, out, footnotes, Math.min(divDepth + 1, 5));
                    out.append("</section>\n");
                }
                case "head" -> {
                    int hLevel = Math.min(Math.max(divDepth, 2), 6);
                    out.append("<h").append(hLevel).append(htmlLangDirAttrs(el, true)).append(">");
                    renderHtmlChildren(el, out, footnotes, divDepth);
                    out.append("</h").append(hLevel).append(">\n");
                }
                case "p" -> {
                    out.append("<p").append(htmlLangDirAttrs(el, true)).append(">");
                    renderHtmlChildren(el, out, footnotes, divDepth);
                    out.append("</p>\n");
                }
                case "quote" -> {
                    boolean isBlock = isBlockParent(parent);
                    if (isBlock) {
                        out.append("<blockquote").append(htmlLangDirAttrs(el, true)).append(">");
                        renderHtmlChildren(el, out, footnotes, divDepth);
                        out.append("</blockquote>\n");
                    } else {
                        out.append("<q").append(htmlLangDirAttrs(el, false)).append(">");
                        renderHtmlChildren(el, out, footnotes, divDepth);
                        out.append("</q>");
                    }
                }
                case "lg" -> {
                    out.append("<div class=\"tei-lg\"").append(htmlLangDirAttrs(el, false)).append(">\n");
                    renderHtmlChildren(el, out, footnotes, divDepth);
                    out.append("</div>\n");
                }
                case "l" -> {
                    out.append("<div class=\"tei-l\"").append(htmlLangDirAttrs(el, true)).append(">");
                    renderHtmlChildren(el, out, footnotes, divDepth);
                    out.append("</div>\n");
                }
                case "list" -> {
                    String listType = el.getAttribute("type");
                    String listTag = "ordered".equals(listType) ? "ol" : "ul";
                    out.append("<").append(listTag).append(">\n");
                    renderHtmlChildren(el, out, footnotes, divDepth);
                    out.append("</").append(listTag).append(">\n");
                }
                case "item" -> {
                    out.append("<li").append(htmlLangDirAttrs(el, true)).append(">");
                    renderHtmlChildren(el, out, footnotes, divDepth);
                    out.append("</li>\n");
                }
                case "table" -> {
                    out.append("<table>\n");
                    renderHtmlChildren(el, out, footnotes, divDepth);
                    out.append("</table>\n");
                }
                case "row" -> {
                    out.append("<tr>");
                    boolean isLabelRow = "label".equals(el.getAttribute("role"));
                    NodeList rowCells = el.getChildNodes();
                    for (int c = 0; c < rowCells.getLength(); c++) {
                        Node cn = rowCells.item(c);
                        if (cn.getNodeType() == Node.ELEMENT_NODE && "cell".equals(localName((Element) cn))) {
                            String cellTag = isLabelRow ? "th" : "td";
                            out.append("<").append(cellTag).append(htmlLangDirAttrs((Element) cn, true)).append(">");
                            renderHtmlChildren((Element) cn, out, footnotes, divDepth);
                            out.append("</").append(cellTag).append(">");
                        }
                    }
                    out.append("</tr>\n");
                }
                case "sp" -> {
                    out.append("<div class=\"tei-sp\">\n");
                    renderHtmlChildren(el, out, footnotes, divDepth);
                    out.append("</div>\n");
                }
                case "speaker" -> {
                    out.append("<div class=\"tei-speaker\"").append(htmlLangDirAttrs(el, true)).append(">");
                    renderHtmlChildren(el, out, footnotes, divDepth);
                    out.append("</div>\n");
                }
                case "hi" -> {
                    String rend = el.getAttribute("rend");
                    switch (rend) {
                        case "bold" -> wrapHtml(out, "strong", el, footnotes, divDepth);
                        case "underline" -> wrapHtml(out, "u", el, footnotes, divDepth);
                        case "superscript" -> wrapHtml(out, "sup", el, footnotes, divDepth);
                        case "small-caps" -> {
                            out.append("<span style=\"font-variant: small-caps\">");
                            renderHtmlChildren(el, out, footnotes, divDepth);
                            out.append("</span>");
                        }
                        default -> wrapHtml(out, "em", el, footnotes, divDepth);
                    }
                }
                case "emph" -> wrapHtml(out, "em", el, footnotes, divDepth);
                case "foreign" -> {
                    out.append("<em class=\"tei-foreign\"").append(htmlLangDirAttrs(el, true)).append(">");
                    renderHtmlChildren(el, out, footnotes, divDepth);
                    out.append("</em>");
                }
                case "add" -> {
                    out.append("<ins class=\"tei-add\">");
                    renderHtmlChildren(el, out, footnotes, divDepth);
                    out.append("</ins>");
                }
                case "del" -> {
                    out.append("<del class=\"tei-del\">");
                    renderHtmlChildren(el, out, footnotes, divDepth);
                    out.append("</del>");
                }
                case "unclear" -> {
                    out.append("<span class=\"tei-unclear\" title=\"Unclear reading\">");
                    renderHtmlChildren(el, out, footnotes, divDepth);
                    out.append("</span>");
                }
                case "gap" -> {
                    String qty = el.getAttribute("quantity");
                    String unit = el.getAttribute("unit");
                    String reason = el.getAttribute("reason");
                    List<String> parts = new ArrayList<>();
                    if (!qty.isBlank()) parts.add(unit.isBlank() ? qty : qty + " " + unit);
                    if (!reason.isBlank()) parts.add(reason);
                    String label = parts.isEmpty() ? "[gap]" : "[gap: " + String.join(", ", parts) + "]";
                    out.append("<span class=\"tei-gap\">").append(escapeXml(label)).append("</span>");
                }
                case "choice" -> {
                    ChoicePair pair = readChoicePair(el);
                    String display = !pair.secondary().isBlank() ? pair.secondary() : pair.primary();
                    out.append("<span class=\"tei-choice\" title=\"")
                        .append(escapeXml(pair.primaryTag() + ": " + pair.primary() + " → " + pair.secondaryTag() + ": " + pair.secondary()))
                        .append("\">")
                        .append(escapeXml(display));
                    if (!pair.primary().isBlank() && !pair.secondary().isBlank()) {
                        out.append(" <span class=\"tei-choice-orig\">[").append(escapeXml(pair.primary())).append("]</span>");
                    }
                    out.append("</span>");
                }
                case "note" -> {
                    StringBuilder noteBuf = new StringBuilder();
                    renderHtmlChildren(el, noteBuf, footnotes, divDepth);
                    footnotes.add(noteBuf.toString().trim());
                    int idx = footnotes.size();
                    out.append("<a class=\"tei-fn-ref\" href=\"#fn-").append(idx).append("\">[").append(idx).append("]</a>");
                }
                case "lb" -> out.append("<br />");
                case "pb" -> {
                    String n = el.getAttribute("n");
                    out.append("<span class=\"tei-pb\">p. ").append(escapeXml(n.isBlank() ? "—" : n)).append("</span>");
                }
                default -> renderHtmlChildren(el, out, footnotes, divDepth);
            }
        }
    }

    private void wrapHtml(StringBuilder out, String htmlTag, Element el, List<String> footnotes, int divDepth) {
        out.append("<").append(htmlTag).append(">");
        renderHtmlChildren(el, out, footnotes, divDepth);
        out.append("</").append(htmlTag).append(">");
    }

    // --- Markdown Export ---

    private String exportMarkdown(TeiMetadata meta, Element body) {
        List<String> footnotes = new ArrayList<>();
        StringBuilder sb = new StringBuilder();

        sb.append("---\n");
        sb.append("title: \"").append(meta.title().replace("\"", "\\\"")).append("\"\n");
        if (!meta.author().isBlank()) {
            sb.append("author: \"").append(meta.author().replace("\"", "\\\"")).append("\"\n");
        }
        if (!meta.editor().isBlank()) {
            sb.append("editor: \"").append(meta.editor().replace("\"", "\\\"")).append("\"\n");
        }
        if (!meta.sourceDesc().isBlank()) {
            sb.append("source: \"").append(meta.sourceDesc().replace("\"", "\\\"")).append("\"\n");
        }
        sb.append("---\n\n");
        sb.append("# ").append(meta.title()).append("\n\n");

        renderMarkdownChildren(body, sb, footnotes, 2);

        if (!footnotes.isEmpty()) {
            sb.append("\n---\n\n");
            for (int i = 0; i < footnotes.size(); i++) {
                sb.append("[^").append(i + 1).append("]: ").append(footnotes.get(i)).append("\n");
            }
        }

        return sb.toString().replaceAll("\\n{3,}", "\n\n").trim() + "\n";
    }

    private void renderMarkdownChildren(Element parent, StringBuilder out, List<String> footnotes, int headingLevel) {
        NodeList children = parent.getChildNodes();
        for (int i = 0; i < children.getLength(); i++) {
            Node child = children.item(i);
            if (child.getNodeType() == Node.TEXT_NODE) {
                out.append(child.getNodeValue());
                continue;
            }
            if (child.getNodeType() != Node.ELEMENT_NODE) continue;
            Element el = (Element) child;
            String tag = localName(el);

            switch (tag) {
                case "div" -> renderMarkdownChildren(el, out, footnotes, Math.min(headingLevel + 1, 6));
                case "head" -> {
                    StringBuilder buf = new StringBuilder();
                    renderMarkdownInline(el, buf, footnotes);
                    out.append("#".repeat(Math.max(headingLevel - 1, 2))).append(" ")
                        .append(buf.toString().trim()).append("\n\n");
                }
                case "p" -> {
                    StringBuilder buf = new StringBuilder();
                    renderMarkdownInline(el, buf, footnotes);
                    out.append(buf.toString().trim()).append("\n\n");
                }
                case "quote" -> {
                    StringBuilder buf = new StringBuilder();
                    renderMarkdownInline(el, buf, footnotes);
                    if (isBlockParent(parent)) {
                        out.append("> ").append(buf.toString().trim().replace("\n", "\n> ")).append("\n\n");
                    } else {
                        out.append("\"").append(buf).append("\"");
                    }
                }
                case "lg" -> {
                    renderMarkdownChildren(el, out, footnotes, headingLevel);
                    out.append("\n");
                }
                case "l" -> {
                    StringBuilder buf = new StringBuilder();
                    renderMarkdownInline(el, buf, footnotes);
                    out.append(buf.toString().trim()).append("  \n");
                }
                case "list" -> {
                    boolean ordered = "ordered".equals(el.getAttribute("type"));
                    int itemNum = 1;
                    NodeList items = el.getChildNodes();
                    for (int k = 0; k < items.getLength(); k++) {
                        Node n = items.item(k);
                        if (n.getNodeType() != Node.ELEMENT_NODE) continue;
                        Element childEl = (Element) n;
                        String childTag = localName(childEl);
                        if ("head".equals(childTag)) {
                            StringBuilder buf = new StringBuilder();
                            renderMarkdownInline(childEl, buf, footnotes);
                            out.append("**").append(buf.toString().trim()).append("**\n\n");
                        } else if ("item".equals(childTag)) {
                            StringBuilder buf = new StringBuilder();
                            renderMarkdownInline(childEl, buf, footnotes);
                            out.append(ordered ? (itemNum++ + ". ") : "- ")
                                .append(buf.toString().trim()).append("\n");
                        }
                    }
                    out.append("\n");
                }
                case "table" -> renderMarkdownTable(el, out, footnotes);
                case "sp" -> {
                    renderMarkdownChildren(el, out, footnotes, headingLevel);
                }
                case "speaker" -> {
                    StringBuilder buf = new StringBuilder();
                    renderMarkdownInline(el, buf, footnotes);
                    out.append("**").append(buf.toString().trim().toUpperCase(Locale.ROOT)).append(".**\n\n");
                }
                default -> renderMarkdownInline(el, out, footnotes);
            }
        }
    }

    private void renderMarkdownTable(Element tableEl, StringBuilder out, List<String> footnotes) {
        List<List<String>> rows = new ArrayList<>();
        NodeList children = tableEl.getChildNodes();
        for (int i = 0; i < children.getLength(); i++) {
            Node n = children.item(i);
            if (n.getNodeType() != Node.ELEMENT_NODE || !"row".equals(localName((Element) n))) continue;
            List<String> row = new ArrayList<>();
            NodeList cells = n.getChildNodes();
            for (int c = 0; c < cells.getLength(); c++) {
                Node cn = cells.item(c);
                if (cn.getNodeType() == Node.ELEMENT_NODE && "cell".equals(localName((Element) cn))) {
                    StringBuilder buf = new StringBuilder();
                    renderMarkdownInline((Element) cn, buf, footnotes);
                    row.add(buf.toString().trim().replace("|", "\\|").replace("\n", "<br>"));
                }
            }
            if (!row.isEmpty()) rows.add(row);
        }
        if (rows.isEmpty()) return;

        int colCount = rows.stream().mapToInt(List::size).max().orElse(1);
        for (int r = 0; r < rows.size(); r++) {
            List<String> row = rows.get(r);
            out.append("|");
            for (int c = 0; c < colCount; c++) {
                out.append(" ").append(c < row.size() ? row.get(c) : "").append(" |");
            }
            out.append("\n");
            if (r == 0) {
                out.append("|");
                for (int c = 0; c < colCount; c++) out.append(" --- |");
                out.append("\n");
            }
        }
        out.append("\n");
    }

    private void renderMarkdownInline(Element parent, StringBuilder out, List<String> footnotes) {
        NodeList children = parent.getChildNodes();
        for (int i = 0; i < children.getLength(); i++) {
            Node child = children.item(i);
            if (child.getNodeType() == Node.TEXT_NODE) {
                out.append(child.getNodeValue());
                continue;
            }
            if (child.getNodeType() != Node.ELEMENT_NODE) continue;
            Element el = (Element) child;
            String tag = localName(el);
            switch (tag) {
                case "hi" -> {
                    String rend = el.getAttribute("rend");
                    StringBuilder buf = new StringBuilder();
                    renderMarkdownInline(el, buf, footnotes);
                    if ("bold".equals(rend)) out.append("**").append(buf).append("**");
                    else out.append("*").append(buf).append("*");
                }
                case "emph", "foreign" -> {
                    StringBuilder buf = new StringBuilder();
                    renderMarkdownInline(el, buf, footnotes);
                    out.append("*").append(buf).append("*");
                }
                case "del" -> {
                    StringBuilder buf = new StringBuilder();
                    renderMarkdownInline(el, buf, footnotes);
                    out.append("~~").append(buf).append("~~");
                }
                case "add" -> {
                    StringBuilder buf = new StringBuilder();
                    renderMarkdownInline(el, buf, footnotes);
                    out.append("+").append(buf).append("+");
                }
                case "unclear" -> {
                    StringBuilder buf = new StringBuilder();
                    renderMarkdownInline(el, buf, footnotes);
                    out.append("[").append(buf).append("?]");
                }
                case "gap" -> out.append("[…]");
                case "choice" -> {
                    ChoicePair pair = readChoicePair(el);
                    if (!pair.primary().isBlank() && !pair.secondary().isBlank()) {
                        out.append(pair.secondary()).append(" [").append(pair.primary()).append("]");
                    } else {
                        out.append(!pair.secondary().isBlank() ? pair.secondary() : pair.primary());
                    }
                }
                case "note" -> {
                    StringBuilder buf = new StringBuilder();
                    renderMarkdownInline(el, buf, footnotes);
                    footnotes.add(buf.toString().trim());
                    out.append("[^").append(footnotes.size()).append("]");
                }
                case "lb" -> out.append("  \n");
                case "pb" -> {
                    String n = el.getAttribute("n");
                    out.append(" [p. ").append(n.isBlank() ? "—" : n).append("] ");
                }
                case "quote" -> {
                    StringBuilder buf = new StringBuilder();
                    renderMarkdownInline(el, buf, footnotes);
                    out.append("\"").append(buf).append("\"");
                }
                default -> renderMarkdownInline(el, out, footnotes);
            }
        }
    }

    // --- LaTeX Export ---

    private String exportLatex(Document doc, TeiMetadata meta, Element body) {
        String docLang = detectDocumentLang(doc);
        String bodyText = body.getTextContent();
        boolean hasRtl = isRtlLang(docLang) || containsRtlScript(bodyText) || hasRtlLangAttribute(body);
        boolean mainIsRtl = isRtlLang(docLang) || (docLang.isBlank() && isPredominantlyRtl(bodyText));
        String polyMain = hasRtl
            ? (mainIsRtl ? toPolyglossiaLang(docLang.isBlank() ? detectPrimaryRtlLang(bodyText) : docLang) : "english")
            : null;

        StringBuilder sb = new StringBuilder();
        sb.append("\\documentclass[11pt]{article}\n");
        if (hasRtl) {
            sb.append("% Compile with XeLaTeX or LuaLaTeX for Unicode and Right-to-Left (RTL) script support\n");
            sb.append("\\usepackage{fontspec}\n");
            sb.append("\\usepackage{polyglossia}\n");
            sb.append("\\setmainlanguage{").append(polyMain).append("}\n");
            Set<String> otherLangs = collectPolyglossiaOtherLangs(body, polyMain, bodyText);
            for (String other : otherLangs) {
                sb.append("\\setotherlanguage{").append(other).append("}\n");
            }
            sb.append("% Configure script fonts installed on your system as needed, e.g.:\n");
            sb.append("% \\newfontfamily\\hebrewfont[Script=Hebrew]{Ezra SIL}\n");
            sb.append("% \\newfontfamily\\arabicfont[Script=Arabic]{Amiri}\n");
            sb.append("% \\newfontfamily\\syriacfont[Script=Syriac]{Estrangelo Edessa}\n");
        } else {
            sb.append("\\usepackage[utf8]{inputenc}\n");
            sb.append("\\usepackage[T1]{fontenc}\n");
        }
        sb.append("\\usepackage[margin=1in]{geometry}\n");
        sb.append("\\usepackage{booktabs}\n");
        sb.append("\\usepackage[normalem]{ulem}\n\n");
        sb.append("\\title{").append(escapeLatex(meta.title())).append("}\n");
        if (!meta.author().isBlank()) {
            sb.append("\\author{").append(escapeLatex(meta.author())).append("}\n");
        }
        sb.append("\\date{}\n\n");
        sb.append("\\begin{document}\n");
        sb.append("\\maketitle\n\n");

        renderLatexChildren(body, sb, 0, polyMain);

        sb.append("\\end{document}\n");
        return sb.toString().replaceAll("\\n{3,}", "\n\n");
    }

    private void renderLatexChildren(Element parent, StringBuilder out, int divDepth, String activePolyLang) {
        NodeList children = parent.getChildNodes();
        for (int i = 0; i < children.getLength(); i++) {
            Node child = children.item(i);
            if (child.getNodeType() == Node.TEXT_NODE) {
                String raw = child.getNodeValue();
                if (raw == null || raw.isBlank()) continue;
                out.append(escapeLatex(raw.trim())).append("\n\n");
                continue;
            }
            if (child.getNodeType() != Node.ELEMENT_NODE) continue;
            Element el = (Element) child;
            String tag = localName(el);

            switch (tag) {
                case "div" -> {
                    String explicitLang = activePolyLang != null ? resolveExplicitPolyLang(el) : null;
                    if (explicitLang != null && !explicitLang.equals(activePolyLang)) {
                        out.append("\\begin{").append(explicitLang).append("}\n");
                        renderLatexChildren(el, out, divDepth + 1, explicitLang);
                        out.append("\\end{").append(explicitLang).append("}\n\n");
                    } else {
                        renderLatexChildren(el, out, divDepth + 1, activePolyLang);
                    }
                }
                case "head" -> {
                    String cmd = switch (divDepth) {
                        case 1 -> "\\section{";
                        case 2 -> "\\subsection{";
                        default -> "\\subsubsection{";
                    };
                    StringBuilder buf = new StringBuilder();
                    renderLatexInline(el, buf);
                    String content = buf.toString().trim();
                    String blockLang = resolveBlockPolyLang(el, activePolyLang);
                    if (blockLang != null) {
                        content = "\\text" + blockLang + "{" + content + "}";
                    }
                    out.append(cmd).append(content).append("}\n\n");
                }
                case "p" -> {
                    StringBuilder buf = new StringBuilder();
                    renderLatexInline(el, buf);
                    String content = buf.toString().trim();
                    if (content.isEmpty()) continue;
                    String blockLang = resolveBlockPolyLang(el, activePolyLang);
                    if (blockLang != null) {
                        out.append("\\begin{").append(blockLang).append("}\n")
                            .append(content)
                            .append("\n\\end{").append(blockLang).append("}\n\n");
                    } else {
                        out.append(content).append("\n\n");
                    }
                }
                case "quote" -> {
                    StringBuilder buf = new StringBuilder();
                    renderLatexInline(el, buf);
                    String content = buf.toString().trim();
                    if (isBlockParent(parent)) {
                        String blockLang = resolveBlockPolyLang(el, activePolyLang);
                        if (blockLang != null) {
                            out.append("\\begin{").append(blockLang).append("}\n\\begin{quote}\n")
                                .append(content)
                                .append("\n\\end{quote}\n\\end{").append(blockLang).append("}\n\n");
                        } else {
                            out.append("\\begin{quote}\n").append(content).append("\n\\end{quote}\n\n");
                        }
                    } else {
                        out.append("``").append(buf).append("''");
                    }
                }
                case "lg" -> {
                    out.append("\\begin{verse}\n");
                    renderLatexChildren(el, out, divDepth, activePolyLang);
                    out.append("\\end{verse}\n\n");
                }
                case "l" -> {
                    StringBuilder buf = new StringBuilder();
                    renderLatexInline(el, buf);
                    String content = buf.toString().trim();
                    String blockLang = resolveBlockPolyLang(el, activePolyLang);
                    if (blockLang != null) {
                        content = "\\text" + blockLang + "{" + content + "}";
                    }
                    out.append(content).append(" \\\\\n");
                }
                case "list" -> {
                    String env = "ordered".equals(el.getAttribute("type")) ? "enumerate" : "itemize";
                    out.append("\\begin{").append(env).append("}\n");
                    NodeList items = el.getChildNodes();
                    for (int k = 0; k < items.getLength(); k++) {
                        Node n = items.item(k);
                        if (n.getNodeType() == Node.ELEMENT_NODE && "item".equals(localName((Element) n))) {
                            Element itemEl = (Element) n;
                            StringBuilder buf = new StringBuilder();
                            renderLatexInline(itemEl, buf);
                            String content = buf.toString().trim();
                            String blockLang = resolveBlockPolyLang(itemEl, activePolyLang);
                            if (blockLang != null) {
                                content = "\\text" + blockLang + "{" + content + "}";
                            }
                            out.append("  \\item ").append(content).append("\n");
                        }
                    }
                    out.append("\\end{").append(env).append("}\n\n");
                }
                case "table" -> renderLatexTable(el, out);
                case "sp" -> renderLatexChildren(el, out, divDepth, activePolyLang);
                case "speaker" -> {
                    StringBuilder buf = new StringBuilder();
                    renderLatexInline(el, buf);
                    out.append("\\noindent\\textsc{").append(buf.toString().trim()).append(".} ");
                }
                default -> renderLatexInline(el, out);
            }
        }
    }

    private void renderLatexTable(Element tableEl, StringBuilder out) {
        List<List<String>> rows = new ArrayList<>();
        List<Boolean> headerFlags = new ArrayList<>();
        NodeList children = tableEl.getChildNodes();
        for (int i = 0; i < children.getLength(); i++) {
            Node n = children.item(i);
            if (n.getNodeType() != Node.ELEMENT_NODE || !"row".equals(localName((Element) n))) continue;
            Element rowEl = (Element) n;
            List<String> row = new ArrayList<>();
            NodeList cells = rowEl.getChildNodes();
            for (int c = 0; c < cells.getLength(); c++) {
                Node cn = cells.item(c);
                if (cn.getNodeType() == Node.ELEMENT_NODE && "cell".equals(localName((Element) cn))) {
                    StringBuilder buf = new StringBuilder();
                    renderLatexInline((Element) cn, buf);
                    row.add(buf.toString().trim());
                }
            }
            if (!row.isEmpty()) {
                rows.add(row);
                headerFlags.add("label".equals(rowEl.getAttribute("role")));
            }
        }
        if (rows.isEmpty()) return;

        int colCount = rows.stream().mapToInt(List::size).max().orElse(1);
        out.append("\\begin{center}\n\\begin{tabular}{").append("l".repeat(colCount)).append("}\n\\toprule\n");
        for (int r = 0; r < rows.size(); r++) {
            List<String> row = rows.get(r);
            boolean isHeader = headerFlags.get(r);
            for (int c = 0; c < colCount; c++) {
                if (c > 0) out.append(" & ");
                String val = c < row.size() ? row.get(c) : "";
                out.append(isHeader ? "\\textbf{" + val + "}" : val);
            }
            out.append(" \\\\\n");
            if (isHeader) out.append("\\midrule\n");
        }
        out.append("\\bottomrule\n\\end{tabular}\n\\end{center}\n\n");
    }

    private void renderLatexInline(Element parent, StringBuilder out) {
        NodeList children = parent.getChildNodes();
        for (int i = 0; i < children.getLength(); i++) {
            Node child = children.item(i);
            if (child.getNodeType() == Node.TEXT_NODE) {
                out.append(escapeLatex(child.getNodeValue()));
                continue;
            }
            if (child.getNodeType() != Node.ELEMENT_NODE) continue;
            Element el = (Element) child;
            String tag = localName(el);
            switch (tag) {
                case "hi" -> {
                    String rend = el.getAttribute("rend");
                    StringBuilder buf = new StringBuilder();
                    renderLatexInline(el, buf);
                    switch (rend) {
                        case "bold" -> out.append("\\textbf{").append(buf).append("}");
                        case "underline" -> out.append("\\uline{").append(buf).append("}");
                        case "superscript" -> out.append("\\textsuperscript{").append(buf).append("}");
                        case "small-caps" -> out.append("\\textsc{").append(buf).append("}");
                        default -> out.append("\\emph{").append(buf).append("}");
                    }
                }
                case "emph" -> {
                    StringBuilder buf = new StringBuilder();
                    renderLatexInline(el, buf);
                    out.append("\\emph{").append(buf).append("}");
                }
                case "foreign" -> {
                    StringBuilder buf = new StringBuilder();
                    renderLatexInline(el, buf);
                    String lang = getAttrByLocalName(el, "lang");
                    if (lang != null && isRtlLang(lang)) {
                        out.append("\\text").append(toPolyglossiaLang(lang)).append("{").append(buf).append("}");
                    } else {
                        out.append("\\emph{").append(buf).append("}");
                    }
                }
                case "del" -> {
                    StringBuilder buf = new StringBuilder();
                    renderLatexInline(el, buf);
                    out.append("\\sout{").append(buf).append("}");
                }
                case "add" -> {
                    StringBuilder buf = new StringBuilder();
                    renderLatexInline(el, buf);
                    out.append("\\uline{").append(buf).append("}");
                }
                case "unclear" -> {
                    StringBuilder buf = new StringBuilder();
                    renderLatexInline(el, buf);
                    out.append("[").append(buf).append("?]");
                }
                case "gap" -> out.append("[\\ldots]");
                case "choice" -> {
                    ChoicePair pair = readChoicePair(el);
                    String primary = escapeLatex(pair.primary());
                    String secondary = escapeLatex(pair.secondary());
                    if (!primary.isBlank() && !secondary.isBlank()) {
                        out.append(secondary).append(" [").append(primary).append("]");
                    } else {
                        out.append(!secondary.isBlank() ? secondary : primary);
                    }
                }
                case "note" -> {
                    StringBuilder buf = new StringBuilder();
                    renderLatexInline(el, buf);
                    out.append("\\footnote{").append(buf.toString().trim()).append("}");
                }
                case "lb" -> out.append("\\\\ ");
                case "pb" -> {
                    String n = el.getAttribute("n");
                    out.append("\\marginpar{[p. ").append(escapeLatex(n.isBlank() ? "—" : n)).append("]}");
                }
                case "quote" -> {
                    StringBuilder buf = new StringBuilder();
                    renderLatexInline(el, buf);
                    out.append("``").append(buf).append("''");
                }
                default -> renderLatexInline(el, out);
            }
        }
    }

    // -------------------------------------------------------------------------
    // IIIF MANIFEST LOADER (v2 & v3 Presentation API)
    // -------------------------------------------------------------------------

    public IiifManifestResponse loadIiifManifest(String manifestUrl) {
        if (manifestUrl == null || manifestUrl.isBlank()) {
            throw new IllegalArgumentException("IIIF manifest URL is required.");
        }
        URI uri;
        try {
            uri = URI.create(manifestUrl.trim());
        } catch (IllegalArgumentException ex) {
            throw new IllegalArgumentException("Invalid IIIF manifest URL.");
        }
        String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase(Locale.ROOT);
        if (!scheme.equals("http") && !scheme.equals("https")) {
            throw new IllegalArgumentException("Only http:// and https:// IIIF URLs are supported.");
        }

        HttpRequest req = HttpRequest.newBuilder(uri)
            .timeout(Duration.ofSeconds(15))
            .header("Accept", "application/ld+json, application/json")
            .header("User-Agent", "TeiPress/1.0")
            .GET()
            .build();

        HttpResponse<byte[]> res;
        try {
            res = httpClient.send(req, HttpResponse.BodyHandlers.ofByteArray());
        } catch (IOException | InterruptedException ex) {
            if (ex instanceof InterruptedException) Thread.currentThread().interrupt();
            throw new IllegalArgumentException("Failed to fetch IIIF manifest: " + ex.getMessage());
        }

        if (res.statusCode() < 200 || res.statusCode() >= 300) {
            throw new IllegalArgumentException("IIIF manifest server returned HTTP " + res.statusCode());
        }
        if (res.body().length > MAX_MANIFEST_BYTES) {
            throw new IllegalArgumentException("IIIF manifest exceeds 5 MB limit.");
        }

        return parseIiifManifestJson(new String(res.body(), StandardCharsets.UTF_8));
    }

    public IiifManifestResponse parseIiifManifestJson(String json) {
        JsonNode root;
        try {
            root = objectMapper.readTree(json);
        } catch (Exception ex) {
            throw new IllegalArgumentException("Invalid IIIF manifest JSON: " + ex.getMessage());
        }

        String title = extractIiifLabel(root.get("label"), "IIIF Manuscript");
        List<IiifManifestPage> pages = new ArrayList<>();

        // IIIF Presentation API v3: root.items[] (Canvases)
        JsonNode v3Items = root.get("items");
        if (v3Items != null && v3Items.isArray()) {
            int idx = 1;
            for (JsonNode canvas : v3Items) {
                String label = extractIiifLabel(canvas.get("label"), "Page " + idx);
                String id = canvas.hasNonNull("id") ? canvas.get("id").asString() : "page-" + idx;
                String imageUrl = extractV3CanvasImage(canvas);
                if (imageUrl != null && !imageUrl.isBlank()) {
                    pages.add(new IiifManifestPage(id, label, imageUrl));
                }
                idx++;
            }
        }

        // IIIF Presentation API v2: root.sequences[0].canvases[]
        if (pages.isEmpty()) {
            JsonNode sequences = root.get("sequences");
            if (sequences != null && sequences.isArray() && !sequences.isEmpty()) {
                JsonNode canvases = sequences.get(0).get("canvases");
                if (canvases != null && canvases.isArray()) {
                    int idx = 1;
                    for (JsonNode canvas : canvases) {
                        String label = extractIiifLabel(canvas.get("label"), "Page " + idx);
                        String id = canvas.hasNonNull("@id") ? canvas.get("@id").asString() : "page-" + idx;
                        String imageUrl = extractV2CanvasImage(canvas);
                        if (imageUrl != null && !imageUrl.isBlank()) {
                            pages.add(new IiifManifestPage(id, label, imageUrl));
                        }
                        idx++;
                    }
                }
            }
        }

        if (pages.isEmpty()) {
            throw new IllegalArgumentException("No page images found in IIIF manifest.");
        }

        return new IiifManifestResponse(title, pages);
    }

    private String extractV3CanvasImage(JsonNode canvas) {
        JsonNode pages = canvas.get("items");
        if (pages == null || !pages.isArray() || pages.isEmpty()) return null;
        JsonNode annos = pages.get(0).get("items");
        if (annos == null || !annos.isArray() || annos.isEmpty()) return null;
        JsonNode body = annos.get(0).get("body");
        if (body == null) return null;
        if (body.isArray() && !body.isEmpty()) body = body.get(0);
        return body.hasNonNull("id") ? body.get("id").asString() : null;
    }

    private String extractV2CanvasImage(JsonNode canvas) {
        JsonNode images = canvas.get("images");
        if (images == null || !images.isArray() || images.isEmpty()) return null;
        JsonNode resource = images.get(0).get("resource");
        if (resource == null) return null;
        if (resource.hasNonNull("@id")) return resource.get("@id").asString();
        if (resource.hasNonNull("id")) return resource.get("id").asString();
        return null;
    }

    private String extractIiifLabel(JsonNode labelNode, String fallback) {
        if (labelNode == null || labelNode.isNull()) return fallback;
        if (labelNode.isString()) {
            String s = labelNode.asString().trim();
            return s.isEmpty() ? fallback : s;
        }
        if (labelNode.isObject()) {
            // IIIF v3 language map: { "en": ["Folio 1r"] }
            for (String lang : List.of("en", "none")) {
                JsonNode arr = labelNode.get(lang);
                if (arr != null && arr.isArray() && !arr.isEmpty() && arr.get(0).isString()) {
                    return arr.get(0).asString();
                }
            }
            for (Map.Entry<String, JsonNode> entry : labelNode.properties()) {
                JsonNode val = entry.getValue();
                if (val.isArray() && !val.isEmpty() && val.get(0).isString()) {
                    return val.get(0).asString();
                }
            }
        }
        return fallback;
    }

    // -------------------------------------------------------------------------
    // XML & Formatting Helpers
    // -------------------------------------------------------------------------

    private record ChoicePair(String primaryTag, String primary, String secondaryTag, String secondary) {}

    private ChoicePair readChoicePair(Element choiceEl) {
        Map<String, String> children = new LinkedHashMap<>();
        NodeList list = choiceEl.getChildNodes();
        for (int i = 0; i < list.getLength(); i++) {
            Node n = list.item(i);
            if (n.getNodeType() == Node.ELEMENT_NODE) {
                children.put(localName((Element) n), n.getTextContent().trim());
            }
        }
        if (children.containsKey("orig") || children.containsKey("reg")) {
            return new ChoicePair("orig", children.getOrDefault("orig", ""), "reg", children.getOrDefault("reg", ""));
        }
        if (children.containsKey("abbr") || children.containsKey("expan")) {
            return new ChoicePair("abbr", children.getOrDefault("abbr", ""), "expan", children.getOrDefault("expan", ""));
        }
        return new ChoicePair("sic", children.getOrDefault("sic", ""), "corr", children.getOrDefault("corr", ""));
    }

    private Document parseXmlSecure(ByteArrayInputStream input) {
        try {
            DocumentBuilderFactory factory = DocumentBuilderFactory.newInstance();
            factory.setNamespaceAware(true);
            factory.setFeature(XMLConstants.FEATURE_SECURE_PROCESSING, true);
            factory.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
            factory.setFeature("http://xml.org/sax/features/external-general-entities", false);
            factory.setFeature("http://xml.org/sax/features/external-parameter-entities", false);
            factory.setAttribute(XMLConstants.ACCESS_EXTERNAL_DTD, "");
            factory.setAttribute(XMLConstants.ACCESS_EXTERNAL_SCHEMA, "");
            DocumentBuilder builder = factory.newDocumentBuilder();
            return builder.parse(new InputSource(input));
        } catch (Exception ex) {
            throw new IllegalArgumentException("Failed to parse XML: " + ex.getMessage());
        }
    }

    private static boolean isBlockParent(Element parent) {
        String p = localName(parent);
        return "div".equals(p) || "body".equals(p) || "sp".equals(p);
    }

    private static String localName(Element el) {
        return el.getLocalName() != null ? el.getLocalName() : el.getTagName();
    }

    private static Element firstChildByLocalName(Element parent, String target) {
        NodeList children = parent.getChildNodes();
        for (int i = 0; i < children.getLength(); i++) {
            Node n = children.item(i);
            if (n.getNodeType() == Node.ELEMENT_NODE && target.equals(localName((Element) n))) {
                return (Element) n;
            }
        }
        return null;
    }

    private static String getAttrByLocalName(Element el, String target) {
        var attrs = el.getAttributes();
        for (int i = 0; i < attrs.getLength(); i++) {
            Node a = attrs.item(i);
            String local = a.getLocalName() != null ? a.getLocalName() : a.getNodeName();
            if (target.equals(local) || a.getNodeName().endsWith(":" + target)) {
                return a.getNodeValue();
            }
        }
        return null;
    }

    private static Element findFirstElement(Document doc, String localName) {
        NodeList nodes = doc.getElementsByTagNameNS("*", localName);
        return nodes.getLength() > 0 ? (Element) nodes.item(0) : null;
    }

    private static Element findFirstDescendant(Element parent, String localName) {
        NodeList nodes = parent.getElementsByTagNameNS("*", localName);
        return nodes.getLength() > 0 ? (Element) nodes.item(0) : null;
    }

    private static String textOfFirst(Element parent, String localName, String fallback) {
        Element el = findFirstDescendant(parent, localName);
        if (el == null) return fallback;
        String text = el.getTextContent().trim().replaceAll("\\s+", " ");
        return text.isEmpty() ? fallback : text;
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

    private static final Set<String> RTL_LANG_PREFIXES = Set.of(
        "ar", "arc", "arz", "ckb", "dv", "fa", "he", "iw", "ji", "jpa",
        "khw", "ks", "mzn", "nqo", "pnb", "prs", "ps", "sam", "sd",
        "syc", "syr", "tmr", "ug", "ur", "yi"
    );

    private static final Set<String> RTL_SCRIPT_SUBTAGS = Set.of(
        "arab", "armi", "hebr", "mand", "nkoo", "phnx", "samr", "syrc", "thaa"
    );

    static boolean isRtlLang(String lang) {
        if (lang == null || lang.isBlank()) return false;
        String[] parts = lang.trim().toLowerCase(Locale.ROOT).replace('_', '-').split("-");
        if (RTL_LANG_PREFIXES.contains(parts[0])) return true;
        for (int i = 1; i < parts.length; i++) {
            if (RTL_SCRIPT_SUBTAGS.contains(parts[i])) return true;
        }
        return false;
    }

    static boolean containsRtlScript(String text) {
        if (text == null || text.isEmpty()) return false;
        for (int i = 0; i < text.length(); ) {
            int cp = text.codePointAt(i);
            i += Character.charCount(cp);
            if (isRtlCodepoint(cp)) return true;
        }
        return false;
    }

    static boolean isPredominantlyRtl(String text) {
        if (text == null || text.isEmpty()) return false;
        int rtl = 0;
        int ltr = 0;
        for (int i = 0; i < text.length(); ) {
            int cp = text.codePointAt(i);
            i += Character.charCount(cp);
            if (isRtlCodepoint(cp)) {
                rtl++;
            } else if (Character.isLetter(cp)) {
                ltr++;
            }
        }
        return rtl > 0 && rtl >= ltr;
    }

    static boolean isRtlCodepoint(int cp) {
        return (cp >= 0x0590 && cp <= 0x08FF)
            || (cp >= 0xFB1D && cp <= 0xFDFF)
            || (cp >= 0xFE70 && cp <= 0xFEFF)
            || (cp >= 0x10800 && cp <= 0x109FF);
    }

    static String detectPrimaryRtlLang(String text) {
        if (text == null || text.isEmpty()) return "he";
        int he = 0, ar = 0, syr = 0, arc = 0;
        for (int i = 0; i < text.length(); ) {
            int cp = text.codePointAt(i);
            i += Character.charCount(cp);
            if (cp >= 0x0590 && cp <= 0x05FF) he++;
            else if ((cp >= 0x0600 && cp <= 0x06FF) || (cp >= 0x0750 && cp <= 0x077F) || (cp >= 0x08A0 && cp <= 0x08FF)) ar++;
            else if (cp >= 0x0700 && cp <= 0x074F) syr++;
            else if (cp >= 0x10840 && cp <= 0x1085F) arc++;
        }
        int max = Math.max(Math.max(he, ar), Math.max(syr, arc));
        if (max == 0) return "";
        if (he == max) return "he";
        if (ar == max) return "ar";
        if (syr == max) return "syr";
        return "arc";
    }

    private static String detectDocumentLang(Document doc) {
        for (String tag : List.of("text", "body", "TEI")) {
            Element el = findFirstElement(doc, tag);
            if (el != null) {
                String lang = getAttrByLocalName(el, "lang");
                if (lang != null && !lang.isBlank()) return lang.trim();
            }
        }
        return "";
    }

    private static String htmlLangDirAttrs(Element el, boolean defaultAutoDir) {
        String lang = getAttrByLocalName(el, "lang");
        StringBuilder attrs = new StringBuilder();
        if (lang != null && !lang.isBlank()) {
            attrs.append(" lang=\"").append(escapeXml(lang.trim())).append("\"");
            attrs.append(" dir=\"").append(isRtlLang(lang) ? "rtl" : "ltr").append("\"");
        } else if (defaultAutoDir) {
            attrs.append(" dir=\"auto\"");
        }
        return attrs.toString();
    }

    private static boolean hasRtlLangAttribute(Element root) {
        String selfLang = getAttrByLocalName(root, "lang");
        if (isRtlLang(selfLang)) return true;
        NodeList all = root.getElementsByTagName("*");
        for (int i = 0; i < all.getLength(); i++) {
            Element el = (Element) all.item(i);
            if (isRtlLang(getAttrByLocalName(el, "lang"))) return true;
        }
        return false;
    }

    private static String toPolyglossiaLang(String bcp47) {
        if (bcp47 == null || bcp47.isBlank()) return "hebrew";
        String primary = bcp47.trim().toLowerCase(Locale.ROOT).replace('_', '-').split("-")[0];
        return switch (primary) {
            case "he", "iw" -> "hebrew";
            case "ar", "arz" -> "arabic";
            case "syr", "syc", "arc" -> "syriac";
            case "fa", "pes", "prs" -> "persian";
            case "ur" -> "urdu";
            case "yi", "ji" -> "yiddish";
            case "en" -> "english";
            default -> "hebrew";
        };
    }

    private static boolean isRtlPolyLang(String polyLang) {
        return polyLang != null && !"english".equals(polyLang);
    }

    private static String resolveExplicitPolyLang(Element el) {
        String lang = getAttrByLocalName(el, "lang");
        if (lang == null || lang.isBlank()) return null;
        if (isRtlLang(lang)) return toPolyglossiaLang(lang);
        return "english";
    }

    private static String resolveBlockPolyLang(Element el, String activePolyLang) {
        if (activePolyLang == null) return null;
        String explicit = resolveExplicitPolyLang(el);
        if (explicit != null) {
            return explicit.equals(activePolyLang) ? null : explicit;
        }
        String text = el.getTextContent();
        if (text == null || text.isBlank()) return null;
        if (isPredominantlyRtl(text)) {
            String detected = detectPrimaryRtlLang(text);
            if (!detected.isBlank()) {
                String poly = toPolyglossiaLang(detected);
                return poly.equals(activePolyLang) ? null : poly;
            }
        } else if (isRtlPolyLang(activePolyLang) && !containsRtlScript(text)) {
            return "english";
        }
        return null;
    }

    private static Set<String> collectPolyglossiaOtherLangs(Element body, String mainLang, String bodyText) {
        Set<String> langs = new java.util.LinkedHashSet<>();
        NodeList all = body.getElementsByTagName("*");
        for (int i = 0; i < all.getLength(); i++) {
            Element el = (Element) all.item(i);
            String lang = getAttrByLocalName(el, "lang");
            if (isRtlLang(lang)) {
                String poly = toPolyglossiaLang(lang);
                if (!poly.equals(mainLang)) langs.add(poly);
            } else if ("p".equals(localName(el)) || "head".equals(localName(el)) || "quote".equals(localName(el))) {
                String text = el.getTextContent();
                if (isPredominantlyRtl(text)) {
                    String detected = detectPrimaryRtlLang(text);
                    if (!detected.isBlank()) {
                        String poly = toPolyglossiaLang(detected);
                        if (!poly.equals(mainLang)) langs.add(poly);
                    }
                }
            }
        }
        if (containsRtlScript(bodyText)) {
            String detected = detectPrimaryRtlLang(bodyText);
            if (!detected.isBlank()) {
                String poly = toPolyglossiaLang(detected);
                if (!poly.equals(mainLang)) langs.add(poly);
            }
        }
        if (!"english".equals(mainLang)) {
            langs.add("english");
        }
        return langs;
    }

    private static String escapeLatex(String str) {
        if (str == null) return "";
        StringBuilder sb = new StringBuilder(str.length());
        for (int i = 0; i < str.length(); i++) {
            char c = str.charAt(i);
            switch (c) {
                case '\\' -> sb.append("\\textbackslash{}");
                case '{' -> sb.append("\\{");
                case '}' -> sb.append("\\}");
                case '$' -> sb.append("\\$");
                case '&' -> sb.append("\\&");
                case '#' -> sb.append("\\#");
                case '%' -> sb.append("\\%");
                case '_' -> sb.append("\\_");
                case '^' -> sb.append("\\textasciicircum{}");
                case '~' -> sb.append("\\textasciitilde{}");
                default -> sb.append(c);
            }
        }
        return sb.toString();
    }
}
