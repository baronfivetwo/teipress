package com.hds.teieditor.dto;

import jakarta.validation.constraints.NotBlank;

public record ExportRequest(
    @NotBlank(message = "TEI XML content is required")
    String xml,
    @NotBlank(message = "Export format is required")
    String format
) {}
