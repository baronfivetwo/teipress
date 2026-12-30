package com.hds.teieditor.controller;

import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.hds.teieditor.dto.ValidationRequest;
import com.hds.teieditor.dto.ValidationResponse;
import com.hds.teieditor.service.TeiValidationService;

@RestController
@RequestMapping("/api")
@CrossOrigin(origins = "http://localhost:5173")
public class TeiValidationController {

    private final TeiValidationService validationService;

    public TeiValidationController(TeiValidationService validationService) {
        this.validationService = validationService;
    }

    @PostMapping("/validate")
    public ValidationResponse validateTei(@Valid @RequestBody ValidationRequest request) {
        return validationService.validate(request.xml());
    }
}

