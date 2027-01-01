package com.hds.teieditor.dto;

public record ImportResponse(
    String xml,
    String suggestedFileName,
    String sourceFormat
) {}
