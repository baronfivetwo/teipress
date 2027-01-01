package com.hds.teieditor.controller;

import com.hds.teieditor.dto.CustomSchemaRequest;
import com.hds.teieditor.dto.SchemaInfo;
import com.hds.teieditor.dto.ValidationRequest;
import com.hds.teieditor.dto.ValidationResponse;
import com.hds.teieditor.service.TeiValidationService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api")
@CrossOrigin(origins = {
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "tauri://localhost",
    "http://tauri.localhost",
    "https://tauri.localhost"
})
public class TeiValidationController {

    private final TeiValidationService validationService;

    public TeiValidationController(TeiValidationService validationService) {
        this.validationService = validationService;
    }

    @PostMapping("/validate")
    public ValidationResponse validateTei(@Valid @RequestBody ValidationRequest request) {
        return validationService.validate(request.xml(), request.schemaId());
    }

    @GetMapping("/schemas")
    public List<SchemaInfo> listSchemas() {
        return validationService.listSchemas();
    }

    @PostMapping("/schemas/official/{id}")
    public SchemaInfo loadOfficialSchema(
        @PathVariable("id") String id,
        @RequestParam(name = "refresh", defaultValue = "false") boolean refresh
    ) {
        return validationService.loadOfficialSchema(id, refresh);
    }

    @PostMapping("/schemas/custom")
    public SchemaInfo uploadCustomSchema(@Valid @RequestBody CustomSchemaRequest request) {
        return validationService.uploadCustomSchema(request.fileName(), request.name(), request.content());
    }

    @DeleteMapping("/schemas/{id}")
    public ResponseEntity<Void> deleteSchema(@PathVariable("id") String id) {
        validationService.deleteSchema(id);
        return ResponseEntity.noContent().build();
    }

    @ExceptionHandler(IllegalArgumentException.class)
    public ResponseEntity<Map<String, String>> handleBadRequest(IllegalArgumentException ex) {
        return ResponseEntity.status(HttpStatus.BAD_REQUEST)
            .body(Map.of("message", ex.getMessage() != null ? ex.getMessage() : "Invalid schema request"));
    }
}
