package com.hds.teieditor.service;

import com.hds.teieditor.dto.ImportResponse;
import com.hds.teieditor.dto.ImportedFacsimileImage;
import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.Node;
import org.w3c.dom.NodeList;
import org.xml.sax.InputSource;

import javax.xml.XMLConstants;
import javax.xml.parsers.DocumentBuilder;
import javax.xml.parsers.DocumentBuilderFactory;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Base64;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

/**
 * Converts ALTO XML (v2-v4), PAGE XML (PcGts 2013-2019), and multi-page
 * eScriptorium / Transkribus ZIP bundles into schema-valid TEI P5 XML,
 * preserving paratextual zones losslessly and returning any bundled page scans
 * for the Side-by-Side Facsimile Viewer.
 */
final class AltoPageImportParser {

    private static final String TEI_NS = "http://www.tei-c.org/ns/1.0";
    static final int MAX_ZIP_BYTES = 50 * 1024 * 1024;           // 50 MB compressed
    private static final int MAX_UNCOMPRESSED_BYTES = 80 * 1024 * 1024; // 80 MB total
    private static final int MAX_ZIP_ENTRIES = 500;
    private static final int MAX_FACSIMILE_TOTAL_BYTES = 40 * 1024 * 1024;

    private static final Pattern CUSTOM_STRUCTURE_TYPE = Pattern.compile(
        "structure\\s*\\{[^}]*type\\s*:\\s*([^;}\\s]+)",
        Pattern.CASE_INSENSITIVE
    );
    private static final Pattern NATURAL_NUM_TOKENS = Pattern.compile("(\\d+|\\D+)");

    private enum RegionKind {
        HEADING,
        BODY,
        QUOTE,
        MARGIN,
        FOOTNOTE,
        PARATEXT
    }

    private record ParsedRegion(RegionKind kind, List<String> lines) {}

    private record ParsedPage(
        String format,
        String pageNumber,
        String imageFileName,
        String xmlEntryName,
        List<ParsedRegion> regions
    ) {}

    private record ZipImage(String entryPath, String fileName, String mimeType, byte[] bytes) {}

    private record SectionDraft(String head, List<String> blocks) {}

    private AltoPageImportParser() {}

    static ImportResponse importSingleXml(String xmlContent, String fileName) {
        String baseTitle = stripExtension(fileName);
        Document doc = parseXmlSecure(xmlContent.getBytes(StandardCharsets.UTF_8));
        Element root = doc.getDocumentElement();
        if (root == null) {
            throw new IllegalArgumentException("XML file has no root element.");
        }

        String rootLocal = localName(root);
        if ("TEI".equals(rootLocal) || "text".equals(rootLocal)) {
            throw new IllegalArgumentException(
                "This file is already TEI XML. Use Open… instead of Import… to load TEI documents."
            );
        }

        ParsedPage page;
        if ("alto".equalsIgnoreCase(rootLocal)) {
            page = parseAltoDocument(doc, fileName, 1);
        } else if ("PcGts".equalsIgnoreCase(rootLocal)) {
            page = parsePageXmlDocument(doc, fileName, 1);
        } else {
            throw new IllegalArgumentException(
                "Unsupported XML root <" + rootLocal + ">. Expected ALTO (<alto>) or PAGE (<PcGts>) XML."
            );
        }

        String sourceLabel = "alto".equals(page.format())
            ? "Imported from ALTO XML (" + fileName + ")"
            : "Imported from PAGE XML (" + fileName + ")";
        String teiXml = buildTeiFromPages(
            baseTitle,
            null,
            sourceLabel,
            List.of(page),
            Map.of()
        );
        return new ImportResponse(teiXml, baseTitle + ".tei.xml", page.format(), List.of());
    }

    static ImportResponse importZipArchive(byte[] zipBytes, String fileName) {
        if (zipBytes.length > MAX_ZIP_BYTES) {
            throw new IllegalArgumentException("ZIP archive exceeds 50 MB import limit.");
        }

        Map<String, byte[]> xmlEntries = new LinkedHashMap<>();
        List<ZipImage> images = new ArrayList<>();

        try (ZipInputStream zis = new ZipInputStream(new ByteArrayInputStream(zipBytes))) {
            ZipEntry entry;
            int count = 0;
            int totalBytes = 0;

            while ((entry = zis.getNextEntry()) != null) {
                count++;
                if (count > MAX_ZIP_ENTRIES) {
                    throw new IllegalArgumentException("ZIP archive contains too many entries (max " + MAX_ZIP_ENTRIES + ").");
                }
                if (entry.isDirectory()) continue;

                String name = entry.getName().replace('\\', '/');
                String base = baseName(name);
                if (name.startsWith("__MACOSX/") || base.startsWith("._") || base.startsWith(".")) {
                    continue;
                }

                String lower = base.toLowerCase(Locale.ROOT);
                boolean isXml = lower.endsWith(".xml");
                String imageMime = imageMimeType(lower);
                if (!isXml && imageMime == null) {
                    continue;
                }

                ByteArrayOutputStream out = new ByteArrayOutputStream();
                byte[] buf = new byte[8192];
                int read;
                while ((read = zis.read(buf)) != -1) {
                    totalBytes += read;
                    if (totalBytes > MAX_UNCOMPRESSED_BYTES) {
                        throw new IllegalArgumentException("ZIP archive uncompressed size exceeds 80 MB safety limit.");
                    }
                    out.write(buf, 0, read);
                }

                byte[] data = out.toByteArray();
                if (isXml) {
                    xmlEntries.put(name, data);
                } else {
                    images.add(new ZipImage(name, base, imageMime, data));
                }
            }
        } catch (IOException ex) {
            throw new IllegalArgumentException("Could not read ZIP archive: " + ex.getMessage());
        }

        if (xmlEntries.isEmpty()) {
            throw new IllegalArgumentException("ZIP archive does not contain any ALTO or PAGE XML files.");
        }

        // Extract optional title/author/order from METS.xml or metadata.xml
        String detectedTitle = stripExtension(fileName);
        String detectedAuthor = null;
        List<String> metsXmlOrder = new ArrayList<>();

        for (Map.Entry<String, byte[]> entry : xmlEntries.entrySet()) {
            String baseLower = baseName(entry.getKey()).toLowerCase(Locale.ROOT);
            if ("mets.xml".equals(baseLower) || "metadata.xml".equals(baseLower)) {
                try {
                    Document metaDoc = parseXmlSecure(entry.getValue());
                    String t = extractMetadataTitle(metaDoc);
                    if (t != null && !t.isBlank()) detectedTitle = t;
                    String a = extractMetadataAuthor(metaDoc);
                    if (a != null && !a.isBlank()) detectedAuthor = a;
                    if ("mets.xml".equals(baseLower)) {
                        metsXmlOrder.addAll(extractMetsXmlOrder(metaDoc));
                    }
                } catch (Exception ignored) {
                    // Metadata XML is optional; continue with page XMLs
                }
            }
        }

        // Sort XML entries: METS order first if present, otherwise natural numeric path order
        List<String> orderedXmlPaths = orderXmlEntries(xmlEntries.keySet(), metsXmlOrder);

        List<ParsedPage> pages = new ArrayList<>();
        Set<String> formatsSeen = new LinkedHashSet<>();
        int pageIndex = 1;

        for (String xmlPath : orderedXmlPaths) {
            String baseLower = baseName(xmlPath).toLowerCase(Locale.ROOT);
            if ("mets.xml".equals(baseLower) || "metadata.xml".equals(baseLower)) {
                continue;
            }
            Document doc;
            try {
                doc = parseXmlSecure(xmlEntries.get(xmlPath));
            } catch (Exception ex) {
                continue;
            }
            Element root = doc.getDocumentElement();
            if (root == null) continue;
            String rootLocal = localName(root);

            if ("alto".equalsIgnoreCase(rootLocal)) {
                ParsedPage p = parseAltoDocument(doc, xmlPath, pageIndex++);
                pages.add(p);
                formatsSeen.add("alto");
            } else if ("PcGts".equalsIgnoreCase(rootLocal)) {
                ParsedPage p = parsePageXmlDocument(doc, xmlPath, pageIndex++);
                pages.add(p);
                formatsSeen.add("page");
            }
        }

        if (pages.isEmpty()) {
            throw new IllegalArgumentException(
                "No valid ALTO (<alto>) or PAGE (<PcGts>) XML pages were found in " + fileName + "."
            );
        }

        // Match bundled images to pages and build ImportedFacsimileImage payloads
        Map<String, ZipImage> imageByExactName = new HashMap<>();
        Map<String, ZipImage> imageByStem = new HashMap<>();
        for (ZipImage img : images) {
            imageByExactName.putIfAbsent(img.fileName().toLowerCase(Locale.ROOT), img);
            imageByStem.putIfAbsent(stripExtension(img.fileName()).toLowerCase(Locale.ROOT), img);
        }

        Map<Integer, String> pageFacsRefs = new HashMap<>();
        List<ImportedFacsimileImage> facsimileImages = new ArrayList<>();
        Set<String> usedImageEntries = new LinkedHashSet<>();
        int totalFacsBytes = 0;

        for (int i = 0; i < pages.size(); i++) {
            ParsedPage page = pages.get(i);
            ZipImage matched = matchPageImage(page, imageByExactName, imageByStem);
            if (matched != null) {
                String facsRef = "#" + slugify(stripExtension(matched.fileName()), "page-" + (i + 1));
                pageFacsRefs.put(i, facsRef);
                if (usedImageEntries.add(matched.entryPath()) &&
                    totalFacsBytes + matched.bytes().length <= MAX_FACSIMILE_TOTAL_BYTES) {
                    totalFacsBytes += matched.bytes().length;
                    facsimileImages.add(new ImportedFacsimileImage(
                        matched.fileName(),
                        "p. " + page.pageNumber() + " (" + matched.fileName() + ")",
                        facsRef,
                        matched.mimeType(),
                        Base64.getEncoder().encodeToString(matched.bytes())
                    ));
                }
            }
        }

        String formatTag = formatsSeen.size() == 1 ? formatsSeen.iterator().next() + "-zip" : "alto-page-zip";
        String formatLabel = formatsSeen.contains("alto") && formatsSeen.contains("page")
            ? "ALTO & PAGE XML archive"
            : formatsSeen.contains("alto")
                ? "ALTO XML archive"
                : "PAGE XML archive";

        String sourceDesc = "Imported from " + formatLabel + " (" + fileName + ", " + pages.size()
            + (pages.size() == 1 ? " page)" : " pages)");

        String teiXml = buildTeiFromPages(
            detectedTitle,
            detectedAuthor,
            sourceDesc,
            pages,
            pageFacsRefs
        );

        return new ImportResponse(
            teiXml,
            stripExtension(fileName) + ".tei.xml",
            formatTag,
            facsimileImages
        );
    }

    // -------------------------------------------------------------------------
    // ALTO XML (v2 / v3 / v4)
    // -------------------------------------------------------------------------

    private static ParsedPage parseAltoDocument(Document doc, String entryName, int fallbackPageNum) {
        Map<String, String> tagLabels = new HashMap<>();
        NodeList otherTags = doc.getElementsByTagNameNS("*", "OtherTag");
        for (int i = 0; i < otherTags.getLength(); i++) {
            Element tagEl = (Element) otherTags.item(i);
            String id = tagEl.getAttribute("ID");
            String label = tagEl.getAttribute("LABEL");
            if (!id.isBlank() && !label.isBlank()) {
                tagLabels.put(id.trim(), label.trim());
            }
        }

        String imageFileName = null;
        NodeList fileNameNodes = doc.getElementsByTagNameNS("*", "fileName");
        if (fileNameNodes.getLength() > 0) {
            String text = fileNameNodes.item(0).getTextContent().trim();
            if (!text.isEmpty()) imageFileName = baseName(text);
        }

        String pageNum = String.valueOf(fallbackPageNum);
        List<ParsedRegion> regions = new ArrayList<>();

        NodeList pageNodes = doc.getElementsByTagNameNS("*", "Page");
        if (pageNodes.getLength() > 0) {
            Element pageEl = (Element) pageNodes.item(0);
            String physNr = pageEl.getAttribute("PHYSICAL_IMG_NR").trim();
            if (!physNr.isEmpty()) {
                pageNum = physNr;
            }

            NodeList pageKids = pageEl.getChildNodes();
            for (int i = 0; i < pageKids.getLength(); i++) {
                Node child = pageKids.item(i);
                if (child.getNodeType() != Node.ELEMENT_NODE) continue;
                Element el = (Element) child;
                String zoneName = localName(el);
                RegionKind defaultKind = switch (zoneName) {
                    case "TopMargin", "BottomMargin" -> RegionKind.PARATEXT;
                    case "LeftMargin", "RightMargin" -> RegionKind.MARGIN;
                    default -> RegionKind.BODY;
                };
                collectAltoBlocks(el, tagLabels, defaultKind, regions);
            }
        }

        return new ParsedPage("alto", pageNum, imageFileName, entryName, regions);
    }

    private static void collectAltoBlocks(
        Element container,
        Map<String, String> tagLabels,
        RegionKind defaultKind,
        List<ParsedRegion> out
    ) {
        NodeList children = container.getChildNodes();
        for (int i = 0; i < children.getLength(); i++) {
            Node child = children.item(i);
            if (child.getNodeType() != Node.ELEMENT_NODE) continue;
            Element el = (Element) child;
            String local = localName(el);

            if ("TextBlock".equals(local)) {
                String resolvedLabel = resolveAltoTagLabel(el, tagLabels);
                RegionKind kind = resolvedLabel != null ? classifyRegionType(resolvedLabel) : defaultKind;
                List<String> lines = extractAltoTextLines(el);
                if (!lines.isEmpty()) {
                    out.add(new ParsedRegion(kind, lines));
                }
            } else if ("ComposedBlock".equals(local) || "PrintSpace".equals(local)) {
                String resolvedLabel = resolveAltoTagLabel(el, tagLabels);
                RegionKind nextDefault = resolvedLabel != null ? classifyRegionType(resolvedLabel) : defaultKind;
                collectAltoBlocks(el, tagLabels, nextDefault, out);
            }
        }
    }

    private static String resolveAltoTagLabel(Element el, Map<String, String> tagLabels) {
        String tagRefs = el.getAttribute("TAGREFS").trim();
        if (!tagRefs.isEmpty()) {
            for (String ref : tagRefs.split("\\s+")) {
                String label = tagLabels.get(ref);
                if (label != null && !label.isBlank()) {
                    return label;
                }
            }
        }
        String type = el.getAttribute("TYPE").trim();
        return type.isEmpty() ? null : type;
    }

    private static List<String> extractAltoTextLines(Element textBlock) {
        List<String> lines = new ArrayList<>();
        NodeList children = textBlock.getChildNodes();
        for (int i = 0; i < children.getLength(); i++) {
            Node child = children.item(i);
            if (child.getNodeType() != Node.ELEMENT_NODE) continue;
            Element el = (Element) child;
            if (!"TextLine".equals(localName(el))) continue;

            StringBuilder lineBuf = new StringBuilder();
            NodeList lineKids = el.getChildNodes();
            for (int k = 0; k < lineKids.getLength(); k++) {
                Node item = lineKids.item(k);
                if (item.getNodeType() != Node.ELEMENT_NODE) continue;
                Element token = (Element) item;
                String tName = localName(token);
                if ("String".equals(tName)) {
                    String content = token.getAttribute("CONTENT");
                    if (!content.isEmpty()) {
                        if (lineBuf.length() > 0 && !Character.isWhitespace(lineBuf.charAt(lineBuf.length() - 1))) {
                            // Some ALTO producers omit <SP/> between <String> tokens
                            lineBuf.append(' ');
                        }
                        lineBuf.append(content);
                    }
                } else if ("SP".equals(tName)) {
                    if (lineBuf.length() > 0 && !Character.isWhitespace(lineBuf.charAt(lineBuf.length() - 1))) {
                        lineBuf.append(' ');
                    }
                } else if ("HYP".equals(tName)) {
                    String hyp = token.getAttribute("CONTENT");
                    lineBuf.append(hyp.isEmpty() ? "-" : hyp);
                }
            }

            String cleaned = lineBuf.toString().trim();
            if (!cleaned.isEmpty()) {
                lines.add(cleaned);
            }
        }
        return lines;
    }

    // -------------------------------------------------------------------------
    // PAGE XML (PcGts 2013 / 2017 / 2019)
    // -------------------------------------------------------------------------

    private static ParsedPage parsePageXmlDocument(Document doc, String entryName, int fallbackPageNum) {
        NodeList pageNodes = doc.getElementsByTagNameNS("*", "Page");
        String imageFileName = null;
        List<ParsedRegion> regions = new ArrayList<>();

        if (pageNodes.getLength() > 0) {
            Element pageEl = (Element) pageNodes.item(0);
            String imgAttr = pageEl.getAttribute("imageFilename").trim();
            if (!imgAttr.isEmpty()) {
                imageFileName = baseName(imgAttr);
            }

            // Collect custom ReadingOrder if defined
            List<String> orderedIds = extractPageReadingOrder(pageEl);

            // Collect all TextRegion elements
            Map<String, Element> regionsById = new LinkedHashMap<>();
            List<Element> allRegions = new ArrayList<>();
            NodeList trNodes = pageEl.getElementsByTagNameNS("*", "TextRegion");
            for (int i = 0; i < trNodes.getLength(); i++) {
                Element tr = (Element) trNodes.item(i);
                allRegions.add(tr);
                String id = tr.getAttribute("id").trim();
                if (!id.isEmpty()) {
                    regionsById.put(id, tr);
                }
            }

            List<Element> sortedRegions = new ArrayList<>();
            Set<Element> visited = new LinkedHashSet<>();
            for (String refId : orderedIds) {
                Element tr = regionsById.get(refId);
                if (tr != null && visited.add(tr)) {
                    sortedRegions.add(tr);
                }
            }
            for (Element tr : allRegions) {
                if (visited.add(tr)) {
                    sortedRegions.add(tr);
                }
            }

            for (Element tr : sortedRegions) {
                String regionType = resolvePageRegionType(tr);
                RegionKind kind = regionType != null ? classifyRegionType(regionType) : RegionKind.BODY;
                List<String> lines = extractPageTextLines(tr);
                if (!lines.isEmpty()) {
                    regions.add(new ParsedRegion(kind, lines));
                }
            }
        }

        return new ParsedPage(
            "page",
            String.valueOf(fallbackPageNum),
            imageFileName,
            entryName,
            regions
        );
    }

    private static List<String> extractPageReadingOrder(Element pageEl) {
        record IndexedRef(int index, String regionRef) {}
        List<IndexedRef> refs = new ArrayList<>();

        NodeList roNodes = pageEl.getElementsByTagNameNS("*", "RegionRefIndexed");
        for (int i = 0; i < roNodes.getLength(); i++) {
            Element el = (Element) roNodes.item(i);
            String regionRef = el.getAttribute("regionRef").trim();
            String idxStr = el.getAttribute("index").trim();
            if (regionRef.isEmpty()) continue;
            int idx = i;
            try {
                if (!idxStr.isEmpty()) idx = Integer.parseInt(idxStr);
            } catch (NumberFormatException ignored) {
                // Keep document order fallback
            }
            refs.add(new IndexedRef(idx, regionRef));
        }

        refs.sort(Comparator.comparingInt(IndexedRef::index));
        List<String> out = new ArrayList<>(refs.size());
        for (IndexedRef ref : refs) {
            out.add(ref.regionRef());
        }
        return out;
    }

    private static String resolvePageRegionType(Element tr) {
        String custom = tr.getAttribute("custom").trim();
        if (!custom.isEmpty()) {
            Matcher m = CUSTOM_STRUCTURE_TYPE.matcher(custom);
            if (m.find()) {
                String val = m.group(1).trim();
                if (!val.isEmpty()) return val;
            }
        }
        String type = tr.getAttribute("type").trim();
        return type.isEmpty() ? null : type;
    }

    private static List<String> extractPageTextLines(Element textRegion) {
        List<String> lines = new ArrayList<>();
        NodeList children = textRegion.getChildNodes();
        boolean sawTextLine = false;

        for (int i = 0; i < children.getLength(); i++) {
            Node child = children.item(i);
            if (child.getNodeType() != Node.ELEMENT_NODE) continue;
            Element el = (Element) child;
            if (!"TextLine".equals(localName(el))) continue;
            sawTextLine = true;
            String text = extractPreferredTextEquiv(el);
            if (!text.isEmpty()) {
                lines.add(text);
            }
        }

        // Fallback: region-level TextEquiv when no TextLine children exist
        if (!sawTextLine) {
            String regionText = extractPreferredTextEquiv(textRegion);
            if (!regionText.isEmpty()) {
                for (String rawLine : regionText.replace("\r\n", "\n").replace("\r", "\n").split("\n")) {
                    String trimmed = rawLine.trim();
                    if (!trimmed.isEmpty()) lines.add(trimmed);
                }
            }
        }

        return lines;
    }

    private static String extractPreferredTextEquiv(Element parent) {
        String fallback = "";
        int bestIndex = Integer.MIN_VALUE;
        String best = null;

        NodeList children = parent.getChildNodes();
        for (int i = 0; i < children.getLength(); i++) {
            Node child = children.item(i);
            if (child.getNodeType() != Node.ELEMENT_NODE) continue;
            Element el = (Element) child;
            if (!"TextEquiv".equals(localName(el))) continue;

            Element unicodeEl = firstChildByLocalName(el, "Unicode");
            if (unicodeEl == null) continue;
            String text = unicodeEl.getTextContent().trim();
            if (text.isEmpty()) continue;

            if (fallback.isEmpty()) fallback = text;

            String idxAttr = el.getAttribute("index").trim();
            if (idxAttr.isEmpty()) {
                // Unindexed TextEquiv is commonly the active/primary human transcription
                return text;
            }
            try {
                int idx = Integer.parseInt(idxAttr);
                if (idx >= bestIndex) {
                    bestIndex = idx;
                    best = text;
                }
            } catch (NumberFormatException ignored) {
                // Ignore non-numeric index
            }
        }

        return best != null ? best : fallback;
    }

    // -------------------------------------------------------------------------
    // SegmOnto / PAGE Region Classification -> TEI P5 Assembly
    // -------------------------------------------------------------------------

    private static RegionKind classifyRegionType(String rawType) {
        String normalized = rawType.trim().toLowerCase(Locale.ROOT);
        int colon = normalized.indexOf(':');
        String primary = colon > 0 ? normalized.substring(0, colon) : normalized;
        String compact = primary.replaceAll("[-_\\s]", "");

        if (compact.contains("titlepage") || compact.equals("heading") || compact.equals("title")
            || compact.equals("chapter") || compact.equals("section")) {
            return RegionKind.HEADING;
        }
        if (compact.contains("quotation") || compact.equals("quote") || compact.equals("blockquote")
            || compact.equals("epigraph")) {
            return RegionKind.QUOTE;
        }
        if (compact.contains("footnote") || compact.contains("endnote")) {
            return RegionKind.FOOTNOTE;
        }
        if (compact.contains("margin") || compact.equals("gloss") || compact.equals("commentary")) {
            return RegionKind.MARGIN;
        }
        if (compact.contains("runningtitle") || compact.contains("numbering") || compact.equals("header")
            || compact.equals("footer") || compact.contains("pagenumber") || compact.contains("catchword")
            || compact.contains("signaturemark") || compact.contains("quiremark")
            || compact.contains("dropcapital") || compact.contains("stamp") || compact.contains("seal")) {
            return RegionKind.PARATEXT;
        }
        return RegionKind.BODY;
    }

    private static String buildTeiFromPages(
        String title,
        String author,
        String sourceDesc,
        List<ParsedPage> pages,
        Map<Integer, String> pageFacsRefs
    ) {
        List<SectionDraft> sections = new ArrayList<>();
        SectionDraft current = new SectionDraft(null, new ArrayList<>());

        for (int i = 0; i < pages.size(); i++) {
            ParsedPage page = pages.get(i);
            String facsRef = pageFacsRefs.get(i);
            if (facsRef == null && page.imageFileName() != null && !page.imageFileName().isBlank()) {
                facsRef = "#" + slugify(stripExtension(page.imageFileName()), "page-" + (i + 1));
            }
            String pbTag = buildPbTag(page.pageNumber(), facsRef);
            boolean pbEmitted = false;

            if (page.regions().isEmpty()) {
                current.blocks().add("<p>" + pbTag + "</p>");
                continue;
            }

            for (ParsedRegion region : page.regions()) {
                String joinedLines = joinLinesWithLb(region.lines());
                if (joinedLines.isEmpty()) continue;

                String prefix = "";
                if (!pbEmitted) {
                    prefix = pbTag;
                    pbEmitted = true;
                }

                switch (region.kind()) {
                    case HEADING -> {
                        if (current.head() != null || !current.blocks().isEmpty()) {
                            sections.add(current);
                        }
                        current = new SectionDraft(prefix + joinedLines, new ArrayList<>());
                    }
                    case QUOTE -> current.blocks().add("<quote>" + prefix + joinedLines + "</quote>");
                    case FOOTNOTE -> current.blocks().add(
                        "<p>" + prefix + "<note place=\"foot\">" + joinedLines + "</note></p>"
                    );
                    case MARGIN -> current.blocks().add(
                        "<p>" + prefix + "<note place=\"margin\">" + joinedLines + "</note></p>"
                    );
                    case PARATEXT -> current.blocks().add(
                        "<p>" + prefix + "<note place=\"margin\" type=\"paratext\">" + joinedLines + "</note></p>"
                    );
                    case BODY -> current.blocks().add("<p>" + prefix + joinedLines + "</p>");
                }
            }

            if (!pbEmitted) {
                current.blocks().add("<p>" + pbTag + "</p>");
            }
        }

        if (current.head() != null || !current.blocks().isEmpty() || sections.isEmpty()) {
            sections.add(current);
        }

        String detectedRtlLang = detectRtlLanguageFromPages(pages);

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
        if (!detectedRtlLang.isBlank()) {
            sb.append("    <profileDesc>\n");
            sb.append("      <langUsage>\n");
            sb.append("        <language ident=\"").append(escapeXml(detectedRtlLang)).append("\">")
                .append(escapeXml(rtlLanguageDisplayName(detectedRtlLang)))
                .append("</language>\n");
            sb.append("      </langUsage>\n");
            sb.append("    </profileDesc>\n");
        }
        sb.append("  </teiHeader>\n");
        if (!detectedRtlLang.isBlank()) {
            sb.append("  <text xml:lang=\"").append(escapeXml(detectedRtlLang)).append("\">\n");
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

    private static String detectRtlLanguageFromPages(List<ParsedPage> pages) {
        StringBuilder sample = new StringBuilder();
        for (ParsedPage page : pages) {
            for (ParsedRegion region : page.regions()) {
                for (String line : region.lines()) {
                    sample.append(line).append(' ');
                }
            }
        }
        String text = sample.toString();
        if (!TeiConversionService.isPredominantlyRtl(text)) {
            return "";
        }
        return TeiConversionService.detectPrimaryRtlLang(text);
    }

    private static String rtlLanguageDisplayName(String langCode) {
        return switch (langCode) {
            case "he" -> "Hebrew";
            case "ar" -> "Arabic";
            case "syr" -> "Syriac / Aramaic";
            case "arc" -> "Imperial Aramaic";
            default -> langCode;
        };
    }

    private static String buildPbTag(String pageNumber, String facsRef) {
        StringBuilder pb = new StringBuilder("<pb");
        if (pageNumber != null && !pageNumber.isBlank()) {
            pb.append(" n=\"").append(escapeXml(pageNumber)).append("\"");
        }
        if (facsRef != null && !facsRef.isBlank()) {
            pb.append(" facs=\"").append(escapeXml(facsRef)).append("\"");
        }
        pb.append("/>");
        return pb.toString();
    }

    private static String joinLinesWithLb(List<String> lines) {
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < lines.size(); i++) {
            if (i > 0) sb.append("<lb/>");
            sb.append(escapeXml(lines.get(i)));
        }
        return sb.toString();
    }

    // -------------------------------------------------------------------------
    // METS / Metadata & Archive Helpers
    // -------------------------------------------------------------------------

    private static String extractMetadataTitle(Document doc) {
        for (String tag : List.of("title", "Title")) {
            NodeList list = doc.getElementsByTagNameNS("*", tag);
            for (int i = 0; i < list.getLength(); i++) {
                String text = list.item(i).getTextContent().trim().replaceAll("\\s+", " ");
                if (!text.isEmpty()) return text;
            }
        }
        Element root = doc.getDocumentElement();
        if (root != null) {
            String label = root.getAttribute("LABEL").trim();
            if (!label.isEmpty()) return label;
        }
        return null;
    }

    private static String extractMetadataAuthor(Document doc) {
        for (String tag : List.of("author", "Author", "creator")) {
            NodeList list = doc.getElementsByTagNameNS("*", tag);
            for (int i = 0; i < list.getLength(); i++) {
                String text = list.item(i).getTextContent().trim().replaceAll("\\s+", " ");
                if (!text.isEmpty()) return text;
            }
        }
        return null;
    }

    private static List<String> extractMetsXmlOrder(Document metsDoc) {
        List<String> order = new ArrayList<>();
        NodeList fileLocats = metsDoc.getElementsByTagNameNS("*", "FLocat");
        for (int i = 0; i < fileLocats.getLength(); i++) {
            Element el = (Element) fileLocats.item(i);
            String href = getAttrByLocalName(el, "href");
            if (href != null && href.toLowerCase(Locale.ROOT).endsWith(".xml")) {
                order.add(href.replace('\\', '/').replaceFirst("^\\./", ""));
            }
        }
        return order;
    }

    private static List<String> orderXmlEntries(Set<String> allEntries, List<String> metsOrder) {
        List<String> sorted = new ArrayList<>(allEntries);
        sorted.sort(AltoPageImportParser::compareNatural);

        if (metsOrder.isEmpty()) {
            return sorted;
        }

        Map<String, String> byNormalized = new HashMap<>();
        Map<String, String> byBase = new HashMap<>();
        for (String path : sorted) {
            byNormalized.put(path.toLowerCase(Locale.ROOT), path);
            byBase.putIfAbsent(baseName(path).toLowerCase(Locale.ROOT), path);
        }

        List<String> result = new ArrayList<>();
        Set<String> seen = new LinkedHashSet<>();
        for (String href : metsOrder) {
            String key = href.toLowerCase(Locale.ROOT);
            String match = byNormalized.getOrDefault(key, byBase.get(baseName(key)));
            if (match != null && seen.add(match)) {
                result.add(match);
            }
        }
        for (String path : sorted) {
            if (seen.add(path)) {
                result.add(path);
            }
        }
        return result;
    }

    private static ZipImage matchPageImage(
        ParsedPage page,
        Map<String, ZipImage> imageByExactName,
        Map<String, ZipImage> imageByStem
    ) {
        if (page.imageFileName() != null && !page.imageFileName().isBlank()) {
            ZipImage exact = imageByExactName.get(page.imageFileName().toLowerCase(Locale.ROOT));
            if (exact != null) return exact;
            ZipImage byStem = imageByStem.get(stripExtension(page.imageFileName()).toLowerCase(Locale.ROOT));
            if (byStem != null) return byStem;
        }
        if (page.xmlEntryName() != null) {
            return imageByStem.get(stripExtension(page.xmlEntryName()).toLowerCase(Locale.ROOT));
        }
        return null;
    }

    private static int compareNatural(String a, String b) {
        Matcher ma = NATURAL_NUM_TOKENS.matcher(a.toLowerCase(Locale.ROOT));
        Matcher mb = NATURAL_NUM_TOKENS.matcher(b.toLowerCase(Locale.ROOT));
        while (ma.find() && mb.find()) {
            String ta = ma.group(1);
            String tb = mb.group(1);
            if (Character.isDigit(ta.charAt(0)) && Character.isDigit(tb.charAt(0))) {
                int cmp = Long.compare(parseSafeLong(ta), parseSafeLong(tb));
                if (cmp != 0) return cmp;
            } else {
                int cmp = ta.compareTo(tb);
                if (cmp != 0) return cmp;
            }
        }
        return a.compareToIgnoreCase(b);
    }

    private static long parseSafeLong(String s) {
        try {
            return Long.parseLong(s);
        } catch (NumberFormatException ex) {
            return Long.MAX_VALUE;
        }
    }

    private static String imageMimeType(String lowerFileName) {
        if (lowerFileName.endsWith(".jpg") || lowerFileName.endsWith(".jpeg")) return "image/jpeg";
        if (lowerFileName.endsWith(".png")) return "image/png";
        if (lowerFileName.endsWith(".webp")) return "image/webp";
        if (lowerFileName.endsWith(".gif")) return "image/gif";
        return null;
    }

    private static Document parseXmlSecure(byte[] bytes) {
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
            return builder.parse(new InputSource(new ByteArrayInputStream(bytes)));
        } catch (Exception ex) {
            throw new IllegalArgumentException("Failed to parse XML: " + ex.getMessage());
        }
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

    private static String baseName(String path) {
        int slash = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'));
        return slash >= 0 ? path.substring(slash + 1) : path;
    }

    private static String stripExtension(String path) {
        String base = baseName(path);
        int dot = base.lastIndexOf('.');
        String stem = dot > 0 ? base.substring(0, dot) : base;
        return stem.isBlank() ? "imported" : stem;
    }

    private static String slugify(String raw, String fallback) {
        String slug = raw.toLowerCase(Locale.ROOT)
            .replaceAll("[^a-z0-9]+", "-")
            .replaceAll("^-+|-+$", "");
        if (slug.isEmpty()) return fallback;
        if (!Character.isLetter(slug.charAt(0))) {
            slug = "p-" + slug;
        }
        return slug;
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
