package com.hds.teieditor.dto;

public record ValidationIssue(
    int line,
    int column,
    String message,
    String severity,
    String elementName
) {}
