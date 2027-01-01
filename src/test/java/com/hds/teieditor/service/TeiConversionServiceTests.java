package com.hds.teieditor.service;

import com.hds.teieditor.dto.ExportRequest;
import com.hds.teieditor.dto.ExportResponse;
import com.hds.teieditor.dto.IiifManifestResponse;
import com.hds.teieditor.dto.ImportRequest;
import com.hds.teieditor.dto.ImportResponse;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import tools.jackson.databind.ObjectMapper;

import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.util.Base64;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

import static org.assertj.core.api.Assertions.assertThat;

class TeiConversionServiceTests {

    private final TeiConversionService conversionService = new TeiConversionService(new ObjectMapper());

    @Test
    void importsPlainTextMarkdownAndDocxIntoValidTei(@TempDir Path tempDir) throws Exception {
        TeiValidationService validator = new TeiValidationService(tempDir.toString());
        validator.init();

        // 1. Plain text
        ImportResponse txtRes = conversionService.importToTei(
            new ImportRequest("notes.txt", "First line\nSecond line\n\nSecond paragraph.", null)
        );
        assertThat(txtRes.sourceFormat()).isEqualTo("text");
        assertThat(txtRes.suggestedFileName()).isEqualTo("notes.tei.xml");
        assertThat(txtRes.xml()).contains("<lb/>");
        assertThat(validator.validate(txtRes.xml(), "tei_all").valid()).isTrue();

        // 2. Markdown with frontmatter, headings, quote, lists, and inline styles
        String md = """
            ---
            title: "Whaling Notes"
            author: "Herman Melville"
            ---
            # Chapter One

            Call me **Ishmael** with *salt* and `rigging`.

            > A quoted passage.

            - First item
            - Second item

            1. Ordered one
            2. Ordered two
            """;
        ImportResponse mdRes = conversionService.importToTei(new ImportRequest("whaling.md", md, null));
        assertThat(mdRes.sourceFormat()).isEqualTo("markdown");
        assertThat(mdRes.xml()).contains("<author>Herman Melville</author>");
        assertThat(mdRes.xml()).contains("<hi rend=\"bold\">Ishmael</hi>");
        assertThat(mdRes.xml()).contains("<list type=\"ordered\">");
        assertThat(validator.validate(mdRes.xml(), "tei_all").valid()).isTrue();

        // 3. Minimal real DOCX zip containing word/document.xml with heading, formatted paragraph, and table
        String documentXml = """
            <?xml version="1.0" encoding="UTF-8" standalone="yes"?>
            <w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
              <w:body>
                <w:p>
                  <w:pPr><w:pStyle w:val="Heading1"/></w:pPr>
                  <w:r><w:t>Manuscript Heading</w:t></w:r>
                </w:p>
                <w:p>
                  <w:r><w:rPr><w:b/></w:rPr><w:t>Bold</w:t></w:r>
                  <w:r><w:t> and </w:t></w:r>
                  <w:r><w:rPr><w:i/></w:rPr><w:t>italic</w:t></w:r>
                </w:p>
                <w:tbl>
                  <w:tr>
                    <w:trPr><w:tblHeader/></w:trPr>
                    <w:tc><w:p><w:r><w:t>Col A</w:t></w:r></w:p></w:tc>
                    <w:tc><w:p><w:r><w:t>Col B</w:t></w:r></w:p></w:tc>
                  </w:tr>
                  <w:tr>
                    <w:tc><w:p><w:r><w:t>Val 1</w:t></w:r></w:p></w:tc>
                    <w:tc><w:p><w:r><w:t>Val 2</w:t></w:r></w:p></w:tc>
                  </w:tr>
                </w:tbl>
              </w:body>
            </w:document>
            """;
        ByteArrayOutputStream zipBytes = new ByteArrayOutputStream();
        try (ZipOutputStream zos = new ZipOutputStream(zipBytes)) {
            zos.putNextEntry(new ZipEntry("word/document.xml"));
            zos.write(documentXml.getBytes(StandardCharsets.UTF_8));
            zos.closeEntry();
        }
        String docxB64 = Base64.getEncoder().encodeToString(zipBytes.toByteArray());
        ImportResponse docxRes = conversionService.importToTei(new ImportRequest("chapter.docx", null, docxB64));
        assertThat(docxRes.sourceFormat()).isEqualTo("docx");
        assertThat(docxRes.xml()).contains("<head>Manuscript Heading</head>");
        assertThat(docxRes.xml()).contains("<row role=\"label\">");
        assertThat(validator.validate(docxRes.xml(), "tei_all").valid()).isTrue();
    }

    @Test
    void exportsTeiToReadingHtmlMarkdownAndLatex() {
        String teiXml = """
            <?xml version="1.0" encoding="UTF-8"?>
            <TEI xmlns="http://www.tei-c.org/ns/1.0">
              <teiHeader>
                <fileDesc>
                  <titleStmt>
                    <title>Moby-Dick &amp; Notes</title>
                    <author>Herman Melville</author>
                  </titleStmt>
                  <publicationStmt><p>Scholarly Edition</p></publicationStmt>
                  <sourceDesc><p>1851 Print</p></sourceDesc>
                </fileDesc>
                <profileDesc>
                  <particDesc>
                    <listPerson>
                      <person xml:id="ishmael"><persName>Ishmael</persName></person>
                    </listPerson>
                  </particDesc>
                </profileDesc>
              </teiHeader>
              <text>
                <body>
                  <div type="chapter">
                    <head>Loomings</head>
                    <p>Call me <persName ref="#ishmael">Ishmael</persName> <choice><sic>teh</sic><corr>the</corr></choice> narrator.<note place="foot">Opening line.</note></p>
                    <sp who="#ishmael">
                      <speaker>Ishmael</speaker>
                      <p>Aye, captain!</p>
                    </sp>
                  </div>
                </body>
              </text>
            </TEI>
            """;

        ExportResponse html = conversionService.exportFromTei(new ExportRequest(teiXml, "html"));
        assertThat(html.extension()).isEqualTo(".html");
        assertThat(html.content()).contains("<!doctype html>");
        assertThat(html.content()).contains("Moby-Dick &amp; Notes");
        assertThat(html.content()).contains("Opening line.");
        assertThat(html.content()).contains("Index of Entities");

        ExportResponse md = conversionService.exportFromTei(new ExportRequest(teiXml, "markdown"));
        assertThat(md.extension()).isEqualTo(".md");
        assertThat(md.content()).contains("## Loomings");
        assertThat(md.content()).contains("[^1]: Opening line.");
        assertThat(md.content()).contains("**ISHMAEL.**");

        ExportResponse latex = conversionService.exportFromTei(new ExportRequest(teiXml, "latex"));
        assertThat(latex.extension()).isEqualTo(".tex");
        assertThat(latex.content()).contains("\\documentclass[11pt]{article}");
        assertThat(latex.content()).contains("Moby-Dick \\& Notes");
        assertThat(latex.content()).contains("\\footnote{Opening line.}");
    }

    @Test
    void parsesIiifPresentationV2AndV3Manifests() {
        String v3Json = """
            {
              "label": { "en": ["Codex Sample v3"] },
              "items": [
                {
                  "id": "https://example.org/canvas/1",
                  "label": { "en": ["Folio 1r"] },
                  "items": [
                    {
                      "items": [
                        { "body": { "id": "https://example.org/iiif/1r/full/max/0/default.jpg" } }
                      ]
                    }
                  ]
                }
              ]
            }
            """;
        IiifManifestResponse v3 = conversionService.parseIiifManifestJson(v3Json);
        assertThat(v3.title()).isEqualTo("Codex Sample v3");
        assertThat(v3.pages()).hasSize(1);
        assertThat(v3.pages().get(0).label()).isEqualTo("Folio 1r");
        assertThat(v3.pages().get(0).imageUrl()).endsWith("/default.jpg");

        String v2Json = """
            {
              "label": "Codex Sample v2",
              "sequences": [
                {
                  "canvases": [
                    {
                      "@id": "https://example.org/c1",
                      "label": "p. 1",
                      "images": [
                        { "resource": { "@id": "https://example.org/img/p1.jpg" } }
                      ]
                    }
                  ]
                }
              ]
            }
            """;
        IiifManifestResponse v2 = conversionService.parseIiifManifestJson(v2Json);
        assertThat(v2.title()).isEqualTo("Codex Sample v2");
        assertThat(v2.pages()).hasSize(1);
        assertThat(v2.pages().get(0).imageUrl()).isEqualTo("https://example.org/img/p1.jpg");
    }
}
