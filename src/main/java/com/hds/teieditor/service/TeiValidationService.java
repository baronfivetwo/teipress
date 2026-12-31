package com.hds.teieditor.service;

import com.hds.teieditor.dto.ValidationIssue;
import com.hds.teieditor.dto.ValidationResponse;
import com.thaiopensource.util.PropertyMapBuilder;
import com.thaiopensource.validate.Schema;
import com.thaiopensource.validate.SchemaReader;
import com.thaiopensource.validate.ValidateProperty;
import com.thaiopensource.validate.Validator;
import com.thaiopensource.validate.rng.SAXSchemaReader;
import jakarta.annotation.PostConstruct;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Service;
import org.xml.sax.ErrorHandler;
import org.xml.sax.InputSource;
import org.xml.sax.SAXException;
import org.xml.sax.SAXParseException;
import org.xml.sax.XMLReader;

import javax.xml.parsers.SAXParserFactory;
import java.io.InputStream;
import java.io.StringReader;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

@Service
public class TeiValidationService {

    private static final String SCHEMA_PATH = "schemas/tei_all.rng";
    private static final Pattern ELEMENT_NAME_PATTERN = Pattern.compile("element \"([^\"]+)\"");

    private Schema compiledSchema;
    private SAXParserFactory saxParserFactory;

    @PostConstruct
    public void init() throws Exception {
        this.saxParserFactory = SAXParserFactory.newInstance();
        this.saxParserFactory.setNamespaceAware(true);

        SchemaReader schemaReader = SAXSchemaReader.getInstance();
        ClassPathResource resource = new ClassPathResource(SCHEMA_PATH);

        try (InputStream is = resource.getInputStream()) {
            InputSource schemaSource = new InputSource(is);
            schemaSource.setSystemId(resource.getURL().toString());
            this.compiledSchema = schemaReader.createSchema(schemaSource, new PropertyMapBuilder().toPropertyMap());
        }
    }

    public ValidationResponse validate(String rawXml) {
        List<ValidationIssue> issues = new ArrayList<>();
        String xmlToValidate = wrapIfFragment(rawXml);

        ErrorHandler errorHandler = new ErrorHandler() {
            @Override
            public void warning(SAXParseException e) {
                issues.add(toIssue(e, "warning"));
            }

            @Override
            public void error(SAXParseException e) {
                issues.add(toIssue(e, "error"));
            }

            @Override
            public void fatalError(SAXParseException e) throws SAXException {
                issues.add(toIssue(e, "error"));
                throw e;
            }
        };

        try {
            PropertyMapBuilder properties = new PropertyMapBuilder();
            properties.put(ValidateProperty.ERROR_HANDLER, errorHandler);

            Validator validator = compiledSchema.createValidator(properties.toPropertyMap());
            XMLReader xmlReader = saxParserFactory.newSAXParser().getXMLReader();
            xmlReader.setContentHandler(validator.getContentHandler());
            xmlReader.setErrorHandler(errorHandler);

            xmlReader.parse(new InputSource(new StringReader(xmlToValidate)));
        } catch (SAXParseException ignored) {
            // Already recorded by fatalError in ErrorHandler
        } catch (Exception e) {
            issues.add(new ValidationIssue(1, 1, "XML processing error: " + e.getMessage(), "error", null));
        }

        return new ValidationResponse(issues.isEmpty(), issues);
    }

    private ValidationIssue toIssue(SAXParseException e, String severity) {
        String msg = e.getMessage() != null ? e.getMessage() : "Schema validation error";
        Matcher matcher = ELEMENT_NAME_PATTERN.matcher(msg);
        String elementName = matcher.find() ? matcher.group(1) : null;

        return new ValidationIssue(
            Math.max(e.getLineNumber(), 1),
            Math.max(e.getColumnNumber(), 1),
            msg,
            severity,
            elementName
        );
    }

    /**
     * Wraps a standalone <text> snippet into a minimal <TEI> document so standard TEI .rng
     * schemas validate legacy fragments cleanly, while passing full <TEI> documents straight through.
     */
    private String wrapIfFragment(String xml) {
        String trimmed = xml.trim();
        String withoutXmlDecl = trimmed.replaceFirst("^<\\?xml[^>]*\\?>\\s*", "");
        if (withoutXmlDecl.startsWith("<TEI")) {
            return trimmed;
        }
        String normalizedText = withoutXmlDecl
                .replace("xmlns=\"http://www.tei-c.org/ns/1.0\"", "");
        return """
            <TEI xmlns="http://www.tei-c.org/ns/1.0">
              <teiHeader>
                <fileDesc>
                  <titleStmt><title>Draft</title></titleStmt>
                  <publicationStmt><p>Unpublished</p></publicationStmt>
                  <sourceDesc><p>Born digital</p></sourceDesc>
                </fileDesc>
              </teiHeader>
              %s
            </TEI>
            """.formatted(normalizedText);
    }
}
