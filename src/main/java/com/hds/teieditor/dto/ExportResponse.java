package com.hds.teieditor.dto;

public record ExportResponse(
    String content,
    String mimeType,
    String extension
) {}
