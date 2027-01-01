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

    @Test
    void importsAltoPageXmlAndMultiPageZipWithImagesIntoValidTei(@TempDir Path tempDir) throws Exception {
        TeiValidationService validator = new TeiValidationService(tempDir.toString());
        validator.init();

        // 1. Single ALTO v4 XML with SegmOnto tags & lossless paratext
        String altoXml = """
            <?xml version="1.0" encoding="UTF-8"?>
            <alto xmlns="http://www.loc.gov/standards/alto/ns-v4#">
              <Description>
                <sourceImageInformation>
                  <fileName>folio_1r.jpg</fileName>
                </sourceImageInformation>
              </Description>
              <Tags>
                <OtherTag ID="BT1" LABEL="RunningTitleZone"/>
                <OtherTag ID="BT2" LABEL="TitlePageZone"/>
                <OtherTag ID="BT3" LABEL="MainZone"/>
                <OtherTag ID="BT4" LABEL="MarginTextZone"/>
              </Tags>
              <Layout>
                <Page ID="P1" PHYSICAL_IMG_NR="1" WIDTH="1000" HEIGHT="1400">
                  <PrintSpace>
                    <TextBlock ID="B1" TAGREFS="BT1">
                      <TextLine><String CONTENT="LIBER"/><SP/><String CONTENT="PRIMUS"/></TextLine>
                    </TextBlock>
                    <TextBlock ID="B2" TAGREFS="BT2">
                      <TextLine><String CONTENT="Chapter"/><SP/><String CONTENT="One"/></TextLine>
                    </TextBlock>
                    <TextBlock ID="B3" TAGREFS="BT3">
                      <TextLine><String CONTENT="First"/><SP/><String CONTENT="line"/><SP/><String CONTENT="manu"/><HYP CONTENT="-"/></TextLine>
                      <TextLine><String CONTENT="script"/><SP/><String CONTENT="text."/></TextLine>
                    </TextBlock>
                    <TextBlock ID="B4" TAGREFS="BT4">
                      <TextLine><String CONTENT="Marginal"/><SP/><String CONTENT="gloss."/></TextLine>
                    </TextBlock>
                  </PrintSpace>
                </Page>
              </Layout>
            </alto>
            """;

        ImportResponse altoRes = conversionService.importToTei(new ImportRequest("folio_1r.xml", altoXml, null));
        assertThat(altoRes.sourceFormat()).isEqualTo("alto");
        assertThat(altoRes.xml()).contains("<pb n=\"1\" facs=\"#folio-1r\"/>");
        assertThat(altoRes.xml()).contains("<note place=\"margin\" type=\"paratext\">LIBER PRIMUS</note>");
        assertThat(altoRes.xml()).contains("<head>Chapter One</head>");
        assertThat(altoRes.xml()).contains("First line manu-<lb/>script text.");
        assertThat(altoRes.xml()).contains("<note place=\"margin\">Marginal gloss.</note>");
        assertThat(validator.validate(altoRes.xml(), "tei_all").valid()).isTrue();

        // 2. Single PAGE XML (PcGts) with custom ReadingOrder + SegmOnto custom attributes
        String pageXml = """
            <?xml version="1.0" encoding="UTF-8"?>
            <PcGts xmlns="http://schema.primaresearch.org/PAGE/gts/pagecontent/2019-07-15">
              <Page imageFilename="folio_2r.png" imageWidth="1200" imageHeight="1800">
                <ReadingOrder>
                  <OrderedGroup id="ro1">
                    <RegionRefIndexed index="0" regionRef="r_head"/>
                    <RegionRefIndexed index="1" regionRef="r_body"/>
                    <RegionRefIndexed index="2" regionRef="r_num"/>
                  </OrderedGroup>
                </ReadingOrder>
                <TextRegion id="r_num" custom="structure {type:NumberingZone;}">
                  <TextLine id="l_num"><TextEquiv><Unicode>2r</Unicode></TextEquiv></TextLine>
                </TextRegion>
                <TextRegion id="r_body" custom="structure {type:MainZone:column;}">
                  <TextLine id="l_1"><TextEquiv><Unicode>Transcribed line one</Unicode></TextEquiv></TextLine>
                  <TextLine id="l_2"><TextEquiv><Unicode>Transcribed line two</Unicode></TextEquiv></TextLine>
                </TextRegion>
                <TextRegion id="r_head" type="heading">
                  <TextLine id="l_h"><TextEquiv><Unicode>Second Folio</Unicode></TextEquiv></TextLine>
                </TextRegion>
              </Page>
            </PcGts>
            """;

        ImportResponse pageRes = conversionService.importToTei(new ImportRequest("folio_2r.xml", pageXml, null));
        assertThat(pageRes.sourceFormat()).isEqualTo("page");
        assertThat(pageRes.xml()).contains("<head><pb n=\"1\" facs=\"#folio-2r\"/>Second Folio</head>");
        assertThat(pageRes.xml()).contains("<p>Transcribed line one<lb/>Transcribed line two</p>");
        assertThat(pageRes.xml()).contains("<note place=\"margin\" type=\"paratext\">2r</note>");
        assertThat(validator.validate(pageRes.xml(), "tei_all").valid()).isTrue();

        // 3. Multi-page eScriptorium/Transkribus ZIP with METS.xml, 2 pages, and bundled PNG scan
        String metsXml = """
            <?xml version="1.0" encoding="UTF-8"?>
            <mets xmlns="http://www.loc.gov/METS/" xmlns:xlink="http://www.w3.org/1999/xlink" LABEL="Medieval Codex">
              <fileSec>
                <fileGrp USE="EXPORT">
                  <file ID="f1"><FLocat xlink:href="page/folio_1r.xml"/></file>
                  <file ID="f2"><FLocat xlink:href="page/folio_2r.xml"/></file>
                </fileGrp>
              </fileSec>
            </mets>
            """;
        byte[] tinyPng = new byte[] {(byte) 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A};

        ByteArrayOutputStream zipBytes = new ByteArrayOutputStream();
        try (ZipOutputStream zos = new ZipOutputStream(zipBytes)) {
            zos.putNextEntry(new ZipEntry("METS.xml"));
            zos.write(metsXml.getBytes(StandardCharsets.UTF_8));
            zos.closeEntry();

            zos.putNextEntry(new ZipEntry("page/folio_2r.xml"));
            zos.write(pageXml.getBytes(StandardCharsets.UTF_8));
            zos.closeEntry();

            zos.putNextEntry(new ZipEntry("page/folio_1r.xml"));
            zos.write(altoXml.getBytes(StandardCharsets.UTF_8));
            zos.closeEntry();

            zos.putNextEntry(new ZipEntry("folio_2r.png"));
            zos.write(tinyPng);
            zos.closeEntry();
        }

        String zipB64 = Base64.getEncoder().encodeToString(zipBytes.toByteArray());
        ImportResponse zipRes = conversionService.importToTei(new ImportRequest("codex_export.zip", null, zipB64));
        assertThat(zipRes.sourceFormat()).isEqualTo("alto-page-zip");
        assertThat(zipRes.xml()).contains("<title>Medieval Codex</title>");
        assertThat(zipRes.xml().indexOf("LIBER PRIMUS")).isLessThan(zipRes.xml().indexOf("Second Folio"));
        assertThat(zipRes.facsimileImages()).hasSize(1);
        assertThat(zipRes.facsimileImages().get(0).facsRef()).isEqualTo("#folio-2r");
        assertThat(zipRes.facsimileImages().get(0).mimeType()).isEqualTo("image/png");
        assertThat(validator.validate(zipRes.xml(), "tei_all").valid()).isTrue();
    }

    @Test
    void detectsRtlInPageXmlImportAndExportsRtlHtmlAndLatex(@TempDir Path tempDir) throws Exception {
        TeiValidationService validator = new TeiValidationService(tempDir.toString());
        validator.init();

        String hebrewPageXml = """
            <?xml version="1.0" encoding="UTF-8"?>
            <PcGts xmlns="http://schema.primaresearch.org/PAGE/gts/pagecontent/2019-07-15">
              <Page imageFilename="ms_heb_1r.png" imageWidth="800" imageHeight="1200">
                <TextRegion id="r1" type="heading">
                  <TextLine id="l1"><TextEquiv><Unicode>בראשית</Unicode></TextEquiv></TextLine>
                </TextRegion>
                <TextRegion id="r2" type="paragraph">
                  <TextLine id="l2"><TextEquiv><Unicode>בראשית ברא אלהים את השמים ואת הארץ</Unicode></TextEquiv></TextLine>
                </TextRegion>
              </Page>
            </PcGts>
            """;

        ImportResponse rtlImport = conversionService.importToTei(
            new ImportRequest("ms_heb_1r.xml", hebrewPageXml, null)
        );
        assertThat(rtlImport.xml()).contains("<text xml:lang=\"he\">");
        assertThat(rtlImport.xml()).contains("<language ident=\"he\">Hebrew</language>");
        assertThat(validator.validate(rtlImport.xml(), "tei_all").valid()).isTrue();

        ExportResponse rtlHtml = conversionService.exportFromTei(new ExportRequest(rtlImport.xml(), "html"));
        assertThat(rtlHtml.content()).contains("<html lang=\"he\" dir=\"rtl\">");
        assertThat(rtlHtml.content()).contains("border-inline-start");
        assertThat(rtlHtml.content()).contains("unicode-bidi: isolate");

        String bilingualTei = """
            <TEI xmlns="http://www.tei-c.org/ns/1.0">
              <teiHeader>
                <fileDesc>
                  <titleStmt><title>Bilingual Gloss</title></titleStmt>
                  <publicationStmt><p>Test</p></publicationStmt>
                  <sourceDesc><p>Born digital</p></sourceDesc>
                </fileDesc>
              </teiHeader>
              <text>
                <body>
                  <div type="section">
                    <p>תסש ול דתכ זותכ</p>
                    <p>The Hebrew word <foreign xml:lang="he">שלום</foreign> means peace.</p>
                  </div>
                </body>
              </text>
            </TEI>
            """;

        ExportResponse biHtml = conversionService.exportFromTei(new ExportRequest(bilingualTei, "html"));
        assertThat(biHtml.content()).contains("<em class=\"tei-foreign\" lang=\"he\" dir=\"rtl\">שלום</em>");

        ExportResponse biLatex = conversionService.exportFromTei(new ExportRequest(bilingualTei, "latex"));
        assertThat(biLatex.content()).contains("\\usepackage{polyglossia}");
        assertThat(biLatex.content()).contains("\\setotherlanguage{hebrew}");
        assertThat(biLatex.content()).contains("\\begin{hebrew}\nתסש ול דתכ זותכ\n\\end{hebrew}");
        assertThat(biLatex.content()).contains("\\texthebrew{שלום}");
        assertThat(biLatex.content()).contains("\n\\end{document}\n");

        // Round-trip our exported bilingual LaTeX back into valid TEI P5
        ImportResponse roundTripped = conversionService.importToTei(
            new ImportRequest("bilingual.tex", biLatex.content(), null)
        );
        assertThat(roundTripped.sourceFormat()).isEqualTo("latex");
        assertThat(roundTripped.xml()).contains("<title>Bilingual Gloss</title>");
        assertThat(roundTripped.xml()).contains("<p xml:lang=\"he\">תסש ול דתכ זותכ</p>");
        assertThat(roundTripped.xml()).contains("<foreign xml:lang=\"he\">שלום</foreign>");
        assertThat(validator.validate(roundTripped.xml(), "tei_all").valid()).isTrue();
    }

    @Test
    void importsFullLatexDocumentIntoValidTei(@TempDir Path tempDir) throws Exception {
        TeiValidationService validator = new TeiValidationService(tempDir.toString());
        validator.init();

        String tex = """
            \\documentclass[11pt]{article}
            % Comment line should be ignored
            \\title{Letters \\& Notes}
            \\author{H. Melville}
            \\begin{document}
            \\maketitle

            \\section{Chapter One}

            First paragraph with \\textbf{bold}, \\emph{italic}, \\sout{struck}, and a footnote.\\footnote{Editorial note.}
            \\marginpar{[p. 4]} Second sentence\\\\after line break.

            \\begin{quote}
            Call me Ishmael.
            \\end{quote}

            \\begin{verse}
            Line one of verse \\\\
            Line two of verse \\\\
            \\end{verse}

            \\begin{itemize}
              \\item First item
              \\item Second item
            \\end{itemize}

            \\begin{center}
            \\begin{tabular}{ll}
            \\toprule
            \\textbf{Folio} & \\textbf{Script} \\\\
            \\midrule
            1r & Hebrew \\\\
            \\bottomrule
            \\end{tabular}
            \\end{center}
            \\end{document}
            """;

        ImportResponse imported = conversionService.importToTei(
            new ImportRequest("letters.tex", tex, null)
        );
        assertThat(imported.sourceFormat()).isEqualTo("latex");
        assertThat(imported.suggestedFileName()).isEqualTo("letters.tei.xml");
        assertThat(imported.xml()).contains("<title>Letters &amp; Notes</title>");
        assertThat(imported.xml()).contains("<author>H. Melville</author>");
        assertThat(imported.xml()).contains("<head>Chapter One</head>");
        assertThat(imported.xml()).contains("<hi rend=\"bold\">bold</hi>");
        assertThat(imported.xml()).contains("<hi rend=\"italic\">italic</hi>");
        assertThat(imported.xml()).contains("<del>struck</del>");
        assertThat(imported.xml()).contains("<note place=\"foot\">Editorial note.</note>");
        assertThat(imported.xml()).contains("<pb n=\"4\"/>");
        assertThat(imported.xml()).contains("<lb/>");
        assertThat(imported.xml()).contains("<quote>Call me Ishmael.</quote>");
        assertThat(imported.xml()).contains("<lg type=\"stanza\"><l>Line one of verse</l><l>Line two of verse</l></lg>");
        assertThat(imported.xml()).contains("<list type=\"bulleted\"><item>First item</item><item>Second item</item></list>");
        assertThat(imported.xml()).contains("<row role=\"label\"><cell><hi rend=\"bold\">Folio</hi></cell>");
        assertThat(validator.validate(imported.xml(), "tei_all").valid()).isTrue();
    }
}
