package com.hds.teieditor.dto;

import jakarta.validation.constraints.NotBlank;

public record ImportRequest(
    @NotBlank(message = "File name is required")
    String fileName,
    String content,
    String base64Content
) {}
