package com.hds.teieditor.service;

import com.hds.teieditor.dto.SchemaInfo;
import com.hds.teieditor.dto.ValidationResponse;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.nio.file.Path;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class TeiValidationServiceTests {

    private static final String MINIMAL_VALID_TEI = """
        <?xml version="1.0" encoding="UTF-8"?>
        <TEI xmlns="http://www.tei-c.org/ns/1.0">
          <teiHeader>
            <fileDesc>
              <titleStmt><title>Test</title></titleStmt>
              <publicationStmt><p>Unpublished</p></publicationStmt>
              <sourceDesc><p>Born digital</p></sourceDesc>
            </fileDesc>
          </teiHeader>
          <text>
            <body>
              <div><p>Hello world.</p></div>
            </body>
          </text>
        </TEI>
        """;

    private static final String CUSTOM_STRICT_RNG = """
        <grammar xmlns="http://relaxng.org/ns/structure/1.0" ns="http://www.tei-c.org/ns/1.0">
          <start>
            <element name="TEI">
              <element name="teiHeader"><text/></element>
              <element name="text">
                <element name="body">
                  <element name="div">
                    <element name="p"><text/></element>
                  </element>
                </element>
              </element>
            </element>
          </start>
        </grammar>
        """;

    private static final String CUSTOM_COMPACT_RNC = """
        default namespace = "http://www.tei-c.org/ns/1.0"
        start = element TEI {
          element teiHeader { text },
          element text { element body { element div { element p { text } } } }
        }
        """;

    @Test
    void listsBundledAndOfficialSchemasAndValidatesDefault(@TempDir Path tempDir) throws Exception {
        TeiValidationService service = new TeiValidationService(tempDir.toString());
        service.init();

        List<SchemaInfo> schemas = service.listSchemas();
        assertThat(schemas).anyMatch(s -> s.id().equals("tei_all") && s.source().equals("bundled") && s.cached());
        assertThat(schemas).anyMatch(s -> s.id().equals("tei_lite") && s.source().equals("official") && !s.cached());

        ValidationResponse response = service.validate(MINIMAL_VALID_TEI, "tei_all");
        assertThat(response.valid()).isTrue();
        assertThat(response.issues()).isEmpty();
    }

    @Test
    void uploadsValidatesAndDeletesCustomRngAndRncSchemas(@TempDir Path tempDir) throws Exception {
        TeiValidationService service = new TeiValidationService(tempDir.toString());
        service.init();

        SchemaInfo rngInfo = service.uploadCustomSchema("strict_test.rng", null, CUSTOM_STRICT_RNG);
        assertThat(rngInfo.id()).isEqualTo("custom-strict_test");
        assertThat(rngInfo.source()).isEqualTo("custom");

        String matchingDoc = """
            <TEI xmlns="http://www.tei-c.org/ns/1.0">
              <teiHeader>Simple</teiHeader>
              <text><body><div><p>OK</p></div></body></text>
            </TEI>
            """;
        assertThat(service.validate(matchingDoc, rngInfo.id()).valid()).isTrue();
        assertThat(service.validate(MINIMAL_VALID_TEI, rngInfo.id()).valid()).isFalse();

        SchemaInfo rncInfo = service.uploadCustomSchema("compact_test.rnc", null, CUSTOM_COMPACT_RNC);
        assertThat(service.validate(matchingDoc, rncInfo.id()).valid()).isTrue();

        assertThatThrownBy(() -> service.uploadCustomSchema("broken.rng", null, "<not-valid-rng"))
            .isInstanceOf(IllegalArgumentException.class);

        assertThatThrownBy(() -> service.deleteSchema("tei_all"))
            .isInstanceOf(IllegalArgumentException.class);

        service.deleteSchema(rngInfo.id());
        assertThat(service.listSchemas()).noneMatch(s -> s.id().equals(rngInfo.id()));
    }

    @Test
    void validatesFullTeiWithAuthorityListsAgainstTeiAll(@TempDir Path tempDir) throws Exception {
        TeiValidationService service = new TeiValidationService(tempDir.toString());
        service.init();

        String docWithAuthorities = """
            <?xml version="1.0" encoding="UTF-8"?>
            <TEI xmlns="http://www.tei-c.org/ns/1.0">
              <teiHeader>
                <fileDesc>
                  <titleStmt>
                    <title>Moby-Dick</title>
                    <author>Herman Melville</author>
                  </titleStmt>
                  <publicationStmt>
                    <p>Digital scholarly edition</p>
                  </publicationStmt>
                  <sourceDesc>
                    <p>Born digital</p>
                  </sourceDesc>
                </fileDesc>
                <profileDesc>
                  <particDesc>
                    <listPerson>
                      <person xml:id="ishmael">
                        <persName>Ishmael</persName>
                        <note>Narrator</note>
                      </person>
                    </listPerson>
                    <listOrg>
                      <org xml:id="pequod-co">
                        <orgName>Pequod Whaling Co.</orgName>
                      </org>
                    </listOrg>
                  </particDesc>
                  <settingDesc>
                    <listPlace>
                      <place xml:id="nantucket">
                        <placeName>Nantucket</placeName>
                        <note>Whaling port</note>
                      </place>
                    </listPlace>
                  </settingDesc>
                </profileDesc>
              </teiHeader>
              <text>
                <body>
                  <div type="chapter">
                    <head>Chapter 1</head>
                    <p>Call me <persName ref="#ishmael">Ishmael</persName> from <placeName ref="#nantucket">Nantucket</placeName> of <orgName ref="#pequod-co">Pequod Whaling Co.</orgName></p>
                  </div>
                </body>
              </text>
            </TEI>
            """;

        ValidationResponse response = service.validate(docWithAuthorities, "tei_all");
        assertThat(response.valid()).isTrue();
        assertThat(response.issues()).isEmpty();
    }

    @Test
    void validatesEditorialAndStructuralTagsAgainstTeiAll(@TempDir Path tempDir) throws Exception {
        TeiValidationService service = new TeiValidationService(tempDir.toString());
        service.init();

        String docWithEditorialAndBlocks = """
            <?xml version="1.0" encoding="UTF-8"?>
            <TEI xmlns="http://www.tei-c.org/ns/1.0">
              <teiHeader>
                <fileDesc>
                  <titleStmt><title>Critical Edition Sample</title></titleStmt>
                  <publicationStmt><p>Unpublished</p></publicationStmt>
                  <sourceDesc><p>Manuscript transcription</p></sourceDesc>
                </fileDesc>
                <profileDesc>
                  <particDesc>
                    <listPerson>
                      <person xml:id="ishmael">
                        <persName>Ishmael</persName>
                      </person>
                    </listPerson>
                  </particDesc>
                </profileDesc>
              </teiHeader>
              <text>
                <body>
                  <div type="chapter">
                    <head>Transcription</head>
                    <p>
                      He wrote <add place="above">quickly</add> and crossed out
                      <del rend="strikethrough">slowly</del>, with an
                      <unclear reason="faded" cert="medium">uncertain</unclear> word
                      followed by <gap reason="damaged" quantity="3" unit="words"/>.
                    </p>
                    <p>
                      Dual readings:
                      <choice><sic>teh</sic><corr>the</corr></choice>,
                      <choice><orig>colour</orig><reg>color</reg></choice>, and
                      <choice><abbr>Capt.</abbr><expan>Captain</expan></choice>.
                    </p>
                    <list type="ordered">
                      <head>Crew Manifest</head>
                      <item>First mate</item>
                      <item>Second mate</item>
                    </list>
                    <table>
                      <row role="label">
                        <cell>Name</cell>
                        <cell>Role</cell>
                      </row>
                      <row>
                        <cell>Ishmael</cell>
                        <cell>Narrator</cell>
                      </row>
                    </table>
                    <sp who="#ishmael">
                      <speaker>Ishmael</speaker>
                      <p>Call me Ishmael.</p>
                    </sp>
                  </div>
                </body>
              </text>
            </TEI>
            """;

        ValidationResponse response = service.validate(docWithEditorialAndBlocks, "tei_all");
        assertThat(response.valid()).isTrue();
        assertThat(response.issues()).isEmpty();
    }
}
