package com.hds.teieditor.dto;

import java.util.List;

public record IiifManifestResponse(
    String title,
    List<IiifManifestPage> pages
) {}
