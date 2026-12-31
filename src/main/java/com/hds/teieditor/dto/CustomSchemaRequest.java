package com.hds.teieditor.dto;

import jakarta.validation.constraints.NotBlank;

public record CustomSchemaRequest(
    @NotBlank(message = "Schema file name must not be empty")
    String fileName,
    String name,
    @NotBlank(message = "Schema content must not be empty")
    String content
) {}
