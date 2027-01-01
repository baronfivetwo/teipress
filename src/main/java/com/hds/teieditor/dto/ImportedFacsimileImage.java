package com.hds.teieditor.dto;

public record ImportedFacsimileImage(
    String fileName,
    String label,
    String facsRef,
    String mimeType,
    String base64Data
) {}
