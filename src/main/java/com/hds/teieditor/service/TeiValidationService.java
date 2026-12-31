package com.hds.teieditor.service;

import com.hds.teieditor.dto.SchemaInfo;
import com.hds.teieditor.dto.ValidationIssue;
import com.hds.teieditor.dto.ValidationResponse;
import com.thaiopensource.util.PropertyMapBuilder;
import com.thaiopensource.validate.Schema;
import com.thaiopensource.validate.SchemaReader;
import com.thaiopensource.validate.ValidateProperty;
import com.thaiopensource.validate.Validator;
import com.thaiopensource.validate.rng.CompactSchemaReader;
import com.thaiopensource.validate.rng.SAXSchemaReader;
import jakarta.annotation.PostConstruct;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Service;
import org.xml.sax.ErrorHandler;
import org.xml.sax.InputSource;
import org.xml.sax.SAXException;
import org.xml.sax.SAXParseException;
import org.xml.sax.XMLReader;

import javax.xml.parsers.SAXParserFactory;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.StringReader;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Stream;

@Service
public class TeiValidationService {

    private static final Logger log = LoggerFactory.getLogger(TeiValidationService.class);

    public static final String DEFAULT_SCHEMA_ID = "tei_all";
    private static final String BUNDLED_SCHEMA_PATH = "schemas/tei_all.rng";
    private static final String OFFICIAL_TEI_BASE_URL =
        "https://www.tei-c.org/release/xml/tei/custom/schema/relaxng/";
    private static final int MAX_SCHEMA_BYTES = 10 * 1024 * 1024; // 10 MB
    private static final Pattern ELEMENT_NAME_PATTERN = Pattern.compile("element \"([^\"]+)\"");

    private record OfficialCatalogEntry(String id, String name, String fileName) {
        String downloadUrl() {
            return OFFICIAL_TEI_BASE_URL + fileName;
        }
    }

    private static final List<OfficialCatalogEntry> OFFICIAL_CATALOG = List.of(
        new OfficialCatalogEntry("tei_lite", "TEI Lite", "tei_lite.rng"),
        new OfficialCatalogEntry("tei_bare", "TEI Bare", "tei_bare.rng"),
        new OfficialCatalogEntry("tei_simplePrint", "TEI SimplePrint", "tei_simplePrint.rng"),
        new OfficialCatalogEntry("tei_ms", "TEI Manuscript Description", "tei_ms.rng"),
        new OfficialCatalogEntry("tei_drama", "TEI Drama", "tei_drama.rng"),
        new OfficialCatalogEntry("tei_corpus", "TEI Corpus", "tei_corpus.rng"),
        new OfficialCatalogEntry("tei_speech", "TEI Speech", "tei_speech.rng"),
        new OfficialCatalogEntry("tei_enrich", "TEI Enrich", "tei_enrich.rng")
    );

    private static final Map<String, OfficialCatalogEntry> OFFICIAL_BY_ID = new LinkedHashMap<>();
    static {
        for (OfficialCatalogEntry entry : OFFICIAL_CATALOG) {
            OFFICIAL_BY_ID.put(entry.id(), entry);
        }
    }

    private record CustomSchemaEntry(String id, String name, String fileName, Path filePath) {}

    private final Path schemasRootDir;
    private final Path officialCacheDir;
    private final Path customCacheDir;
    private final HttpClient httpClient;

    private final Map<String, Schema> compiledSchemas = new ConcurrentHashMap<>();
    private final Map<String, CustomSchemaEntry> customSchemas = new ConcurrentHashMap<>();

    private SAXParserFactory saxParserFactory;

    public TeiValidationService(
        @Value("${tei.schemas.dir:${user.home}/.teipress/schemas}") String schemasDir
    ) {
        this.schemasRootDir = Path.of(schemasDir);
        this.officialCacheDir = this.schemasRootDir.resolve("official");
        this.customCacheDir = this.schemasRootDir.resolve("custom");
        this.httpClient = HttpClient.newBuilder()
            .followRedirects(HttpClient.Redirect.NORMAL)
            .connectTimeout(Duration.ofSeconds(15))
            .build();
    }

    @PostConstruct
    public void init() throws Exception {
        this.saxParserFactory = SAXParserFactory.newInstance();
        this.saxParserFactory.setNamespaceAware(true);
        configureSecureSaxFactory(this.saxParserFactory);

        ClassPathResource resource = new ClassPathResource(BUNDLED_SCHEMA_PATH);
        try (InputStream is = resource.getInputStream()) {
            Schema bundled = compileSchema(is, resource.getURL().toString(), false);
            compiledSchemas.put(DEFAULT_SCHEMA_ID, bundled);
        }

        scanCustomSchemasOnDisk();
    }

    private void configureSecureSaxFactory(SAXParserFactory factory) {
        try {
            factory.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
            factory.setFeature("http://xml.org/sax/features/external-general-entities", false);
            factory.setFeature("http://xml.org/sax/features/external-parameter-entities", false);
            factory.setFeature("http://apache.org/xml/features/nonvalidating/load-external-dtd", false);
        } catch (Exception e) {
            log.debug("Could not apply all SAX XXE features: {}", e.getMessage());
        }
    }

    private void scanCustomSchemasOnDisk() {
        if (!Files.isDirectory(customCacheDir)) {
            return;
        }
        try (Stream<Path> files = Files.list(customCacheDir)) {
            files.filter(Files::isRegularFile).forEach(path -> {
                String fileName = path.getFileName().toString();
                if (!isSupportedSchemaFile(fileName)) {
                    return;
                }
                String baseName = stripExtension(fileName);
                String id = "custom-" + sanitizeSlug(baseName);
                customSchemas.put(id, new CustomSchemaEntry(id, baseName, fileName, path));
            });
        } catch (IOException e) {
            log.warn("Unable to scan custom schemas directory {}: {}", customCacheDir, e.getMessage());
        }
    }

    public List<SchemaInfo> listSchemas() {
        List<SchemaInfo> result = new ArrayList<>();

        result.add(new SchemaInfo(
            DEFAULT_SCHEMA_ID,
            "TEI All (Built-in)",
            "tei_all.rng",
            "bundled",
            true,
            null
        ));

        for (OfficialCatalogEntry entry : OFFICIAL_CATALOG) {
            boolean cached = compiledSchemas.containsKey(entry.id())
                || Files.isRegularFile(officialCacheDir.resolve(entry.fileName()));
            result.add(new SchemaInfo(
                entry.id(),
                entry.name(),
                entry.fileName(),
                "official",
                cached,
                entry.downloadUrl()
            ));
        }

        customSchemas.values().stream()
            .sorted(Comparator.comparing(CustomSchemaEntry::name, String.CASE_INSENSITIVE_ORDER))
            .forEach(entry -> result.add(new SchemaInfo(
                entry.id(),
                entry.name(),
                entry.fileName(),
                "custom",
                true,
                null
            )));

        return result;
    }

    public SchemaInfo loadOfficialSchema(String schemaId, boolean forceRefresh) {
        OfficialCatalogEntry entry = OFFICIAL_BY_ID.get(schemaId);
        if (entry == null) {
            throw new IllegalArgumentException("Unknown official TEI schema: " + schemaId);
        }

        Path cacheFile = officialCacheDir.resolve(entry.fileName());

        if (!forceRefresh && compiledSchemas.containsKey(entry.id())) {
            return toOfficialInfo(entry, true);
        }

        if (!forceRefresh && Files.isRegularFile(cacheFile)) {
            try {
                byte[] bytes = Files.readAllBytes(cacheFile);
                Schema compiled = compileSchemaBytes(bytes, cacheFile.toUri().toString(), false);
                compiledSchemas.put(entry.id(), compiled);
                return toOfficialInfo(entry, true);
            } catch (Exception e) {
                log.warn("Cached official schema {} failed to load, re-downloading: {}", entry.id(), e.getMessage());
            }
        }

        byte[] downloaded = downloadOfficialBytes(entry);
        Schema compiled = compileSchemaBytes(downloaded, entry.downloadUrl(), false);
        compiledSchemas.put(entry.id(), compiled);

        try {
            Files.createDirectories(officialCacheDir);
            Files.write(cacheFile, downloaded);
        } catch (IOException e) {
            log.warn("Could not persist official schema {} to {}: {}", entry.id(), cacheFile, e.getMessage());
        }

        return toOfficialInfo(entry, true);
    }

    public SchemaInfo uploadCustomSchema(String rawFileName, String displayName, String content) {
        String cleanFileName = Path.of(rawFileName).getFileName().toString().trim();
        if (!isSupportedSchemaFile(cleanFileName)) {
            throw new IllegalArgumentException("Only RelaxNG (.rng or .rnc) schema files are supported.");
        }

        byte[] bytes = content.getBytes(StandardCharsets.UTF_8);
        if (bytes.length > MAX_SCHEMA_BYTES) {
            throw new IllegalArgumentException("Schema file exceeds maximum allowed size of 10 MB.");
        }

        boolean isCompact = cleanFileName.toLowerCase(Locale.ROOT).endsWith(".rnc");
        String baseName = stripExtension(cleanFileName);
        String slug = sanitizeSlug(baseName);
        String id = "custom-" + slug;
        String ext = isCompact ? ".rnc" : ".rng";
        String storedFileName = slug + ext;
        String resolvedName = (displayName != null && !displayName.isBlank()) ? displayName.trim() : baseName;

        Schema compiled = compileSchemaBytes(bytes, "custom:" + storedFileName, isCompact);

        Path targetPath = customCacheDir.resolve(storedFileName);
        try {
            Files.createDirectories(customCacheDir);
            Files.write(targetPath, bytes);
        } catch (IOException e) {
            log.warn("Could not persist custom schema {} to disk (keeping in memory): {}", id, e.getMessage());
            targetPath = null;
        }

        compiledSchemas.put(id, compiled);
        customSchemas.put(id, new CustomSchemaEntry(id, resolvedName, cleanFileName, targetPath));

        return new SchemaInfo(id, resolvedName, cleanFileName, "custom", true, null);
    }

    public void deleteSchema(String schemaId) {
        if (DEFAULT_SCHEMA_ID.equals(schemaId)) {
            throw new IllegalArgumentException("The built-in TEI All schema cannot be removed.");
        }

        CustomSchemaEntry custom = customSchemas.remove(schemaId);
        if (custom != null) {
            compiledSchemas.remove(schemaId);
            if (custom.filePath() != null) {
                try {
                    Files.deleteIfExists(custom.filePath());
                } catch (IOException e) {
                    log.warn("Failed to delete custom schema file {}: {}", custom.filePath(), e.getMessage());
                }
            }
            return;
        }

        OfficialCatalogEntry official = OFFICIAL_BY_ID.get(schemaId);
        if (official != null) {
            compiledSchemas.remove(schemaId);
            try {
                Files.deleteIfExists(officialCacheDir.resolve(official.fileName()));
            } catch (IOException e) {
                log.warn("Failed to clear cached official schema {}: {}", schemaId, e.getMessage());
            }
            return;
        }

        throw new IllegalArgumentException("Schema not found: " + schemaId);
    }

    public ValidationResponse validate(String rawXml) {
        return validate(rawXml, DEFAULT_SCHEMA_ID);
    }

    public ValidationResponse validate(String rawXml, String schemaId) {
        String resolvedId = (schemaId == null || schemaId.isBlank()) ? DEFAULT_SCHEMA_ID : schemaId.trim();
        Schema schema = resolveCompiledSchema(resolvedId);

        List<ValidationIssue> issues = new ArrayList<>();
        java.util.Set<String> seenIssues = new java.util.HashSet<>();
        String xmlToValidate = wrapIfFragment(rawXml);

        java.util.function.Consumer<ValidationIssue> recordIssue = issue -> {
            String key = issue.line() + ":" + issue.column() + ":" + issue.severity() + ":" + issue.message();
            if (seenIssues.add(key)) {
                issues.add(issue);
            }
        };

        ErrorHandler errorHandler = new ErrorHandler() {
            @Override
            public void warning(SAXParseException e) {
                recordIssue.accept(toIssue(e, "warning"));
            }

            @Override
            public void error(SAXParseException e) {
                recordIssue.accept(toIssue(e, "error"));
            }

            @Override
            public void fatalError(SAXParseException e) throws SAXException {
                recordIssue.accept(toIssue(e, "error"));
                throw e;
            }
        };

        try {
            PropertyMapBuilder properties = new PropertyMapBuilder();
            properties.put(ValidateProperty.ERROR_HANDLER, errorHandler);

            Validator validator = schema.createValidator(properties.toPropertyMap());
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

    private Schema resolveCompiledSchema(String schemaId) {
        Schema existing = compiledSchemas.get(schemaId);
        if (existing != null) {
            return existing;
        }

        if (OFFICIAL_BY_ID.containsKey(schemaId)) {
            loadOfficialSchema(schemaId, false);
            return compiledSchemas.get(schemaId);
        }

        CustomSchemaEntry custom = customSchemas.get(schemaId);
        if (custom != null && custom.filePath() != null && Files.isRegularFile(custom.filePath())) {
            try {
                byte[] bytes = Files.readAllBytes(custom.filePath());
                boolean isCompact = custom.fileName().toLowerCase(Locale.ROOT).endsWith(".rnc");
                Schema compiled = compileSchemaBytes(bytes, custom.filePath().toUri().toString(), isCompact);
                compiledSchemas.put(schemaId, compiled);
                return compiled;
            } catch (Exception e) {
                throw new IllegalArgumentException("Failed to load cached custom schema '" + custom.name() + "': " + e.getMessage());
            }
        }

        throw new IllegalArgumentException("Unknown schema ID: " + schemaId);
    }

    private byte[] downloadOfficialBytes(OfficialCatalogEntry entry) {
        try {
            HttpRequest request = HttpRequest.newBuilder()
                .uri(URI.create(entry.downloadUrl()))
                .timeout(Duration.ofSeconds(25))
                .header("User-Agent", "TeiPress/1.0")
                .GET()
                .build();

            HttpResponse<byte[]> response = httpClient.send(request, HttpResponse.BodyHandlers.ofByteArray());
            if (response.statusCode() != 200) {
                throw new IllegalArgumentException(
                    "Failed to download " + entry.fileName() + " from tei-c.org (HTTP " + response.statusCode() + ")."
                );
            }
            byte[] body = response.body();
            if (body == null || body.length == 0) {
                throw new IllegalArgumentException("Downloaded empty schema from " + entry.downloadUrl());
            }
            if (body.length > MAX_SCHEMA_BYTES) {
                throw new IllegalArgumentException("Downloaded schema exceeds maximum allowed size of 10 MB.");
            }
            return body;
        } catch (IllegalArgumentException e) {
            throw e;
        } catch (Exception e) {
            throw new IllegalArgumentException(
                "Unable to download " + entry.fileName() + " from tei-c.org (are you offline?): " + e.getMessage()
            );
        }
    }

    private Schema compileSchemaBytes(byte[] bytes, String systemId, boolean isCompact) {
        try (InputStream is = new ByteArrayInputStream(bytes)) {
            return compileSchema(is, systemId, isCompact);
        } catch (IllegalArgumentException e) {
            throw e;
        } catch (Exception e) {
            throw new IllegalArgumentException("Invalid RelaxNG schema: " + e.getMessage());
        }
    }

    private Schema compileSchema(InputStream is, String systemId, boolean isCompact) throws Exception {
        List<String> schemaErrors = new ArrayList<>();
        ErrorHandler errorHandler = new ErrorHandler() {
            @Override
            public void warning(SAXParseException e) {
                // Ignore non-fatal schema warnings
            }

            @Override
            public void error(SAXParseException e) {
                schemaErrors.add(formatSchemaError(e));
            }

            @Override
            public void fatalError(SAXParseException e) throws SAXException {
                schemaErrors.add(formatSchemaError(e));
                throw e;
            }
        };

        PropertyMapBuilder props = new PropertyMapBuilder();
        props.put(ValidateProperty.ERROR_HANDLER, errorHandler);

        SchemaReader schemaReader = isCompact
            ? CompactSchemaReader.getInstance()
            : SAXSchemaReader.getInstance();

        InputSource source = new InputSource(is);
        source.setSystemId(systemId);

        try {
            Schema compiled = schemaReader.createSchema(source, props.toPropertyMap());
            if (!schemaErrors.isEmpty()) {
                throw new IllegalArgumentException("Schema compilation errors: " + String.join("; ", schemaErrors));
            }
            return compiled;
        } catch (Exception e) {
            if (!schemaErrors.isEmpty()) {
                throw new IllegalArgumentException("Schema compilation errors: " + String.join("; ", schemaErrors));
            }
            throw new IllegalArgumentException("Failed to compile RelaxNG schema: " + e.getMessage());
        }
    }

    private String formatSchemaError(SAXParseException e) {
        int line = e.getLineNumber();
        String msg = e.getMessage() != null ? e.getMessage() : "Schema syntax error";
        return line > 0 ? "Line " + line + ": " + msg : msg;
    }

    private SchemaInfo toOfficialInfo(OfficialCatalogEntry entry, boolean cached) {
        return new SchemaInfo(
            entry.id(),
            entry.name(),
            entry.fileName(),
            "official",
            cached,
            entry.downloadUrl()
        );
    }

    private boolean isSupportedSchemaFile(String fileName) {
        String lower = fileName.toLowerCase(Locale.ROOT);
        return lower.endsWith(".rng") || lower.endsWith(".rnc");
    }

    private String stripExtension(String fileName) {
        int idx = fileName.lastIndexOf('.');
        return idx > 0 ? fileName.substring(0, idx) : fileName;
    }

    private String sanitizeSlug(String name) {
        String slug = name.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9_-]+", "-").replaceAll("^-+|-+$", "");
        return slug.isEmpty() ? "schema" : slug;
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
