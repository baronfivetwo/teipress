package com.hds.teieditor.dto;

import jakarta.validation.constraints.NotBlank;

public record ValidationRequest(
    @NotBlank(message = "XML payload must not be empty")
    String xml,
    String schemaId
) {
    public ValidationRequest(String xml) {
        this(xml, null);
    }
}
