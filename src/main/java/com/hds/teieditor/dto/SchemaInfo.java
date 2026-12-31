package com.hds.teieditor.dto;

public record SchemaInfo(
    String id,
    String name,
    String fileName,
    String source,
    boolean cached,
    String downloadUrl
) {}
