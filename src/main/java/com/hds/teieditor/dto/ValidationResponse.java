package com.hds.teieditor.dto;

import java.util.List;

public record ValidationResponse(
    boolean valid,
    List<ValidationIssue> issues
) {}
