package com.hds.teieditor.controller;

import com.hds.teieditor.dto.ExportRequest;
import com.hds.teieditor.dto.ExportResponse;
import com.hds.teieditor.dto.IiifManifestResponse;
import com.hds.teieditor.dto.ImportRequest;
import com.hds.teieditor.dto.ImportResponse;
import com.hds.teieditor.service.TeiConversionService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

@RestController
@RequestMapping("/api/convert")
@CrossOrigin(origins = {
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "tauri://localhost",
    "http://tauri.localhost",
    "https://tauri.localhost"
})
public class TeiConversionController {

    private final TeiConversionService conversionService;

    public TeiConversionController(TeiConversionService conversionService) {
        this.conversionService = conversionService;
    }

    @PostMapping("/import")
    public ImportResponse importDocument(@Valid @RequestBody ImportRequest request) {
        return conversionService.importToTei(request);
    }

    @PostMapping("/export")
    public ExportResponse exportDocument(@Valid @RequestBody ExportRequest request) {
        return conversionService.exportFromTei(request);
    }

    @GetMapping("/iiif-manifest")
    public IiifManifestResponse loadIiifManifest(@RequestParam("url") String url) {
        return conversionService.loadIiifManifest(url);
    }

    @ExceptionHandler(IllegalArgumentException.class)
    public ResponseEntity<Map<String, String>> handleBadRequest(IllegalArgumentException ex) {
        return ResponseEntity.status(HttpStatus.BAD_REQUEST)
            .body(Map.of("message", ex.getMessage() != null ? ex.getMessage() : "Conversion error"));
    }
}
