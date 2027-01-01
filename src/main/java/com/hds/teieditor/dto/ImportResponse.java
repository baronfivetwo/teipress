package com.hds.teieditor.dto;

import java.util.List;

public record ImportResponse(
    String xml,
    String suggestedFileName,
    String sourceFormat,
    List<ImportedFacsimileImage> facsimileImages
) {
    public ImportResponse(String xml, String suggestedFileName, String sourceFormat) {
        this(xml, suggestedFileName, sourceFormat, List.of());
    }
}
