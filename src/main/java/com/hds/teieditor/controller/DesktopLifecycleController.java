package com.hds.teieditor.controller;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.SpringApplication;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.net.InetAddress;
import java.util.Map;

@RestController
@RequestMapping("/api/app")
@CrossOrigin(origins = {
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "tauri://localhost",
    "http://tauri.localhost",
    "https://tauri.localhost"
})
public class DesktopLifecycleController {

    private final ConfigurableApplicationContext applicationContext;
    private final boolean desktopMode;

    public DesktopLifecycleController(
        ConfigurableApplicationContext applicationContext,
        @Value("${tei.desktop:false}") boolean desktopMode
    ) {
        this.applicationContext = applicationContext;
        this.desktopMode = desktopMode;
    }

    @GetMapping("/info")
    public Map<String, Object> appInfo() {
        return Map.of(
            "desktop", desktopMode,
            "canShutdown", desktopMode
        );
    }

    @PostMapping("/shutdown")
    public ResponseEntity<Map<String, String>> shutdown(HttpServletRequest request) {
        if (!desktopMode || !isLoopbackAddress(request.getRemoteAddr())) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN)
                .body(Map.of("message", "Shutdown is only available in local desktop mode."));
        }

        Thread stopper = new Thread(() -> {
            try {
                Thread.sleep(150);
            } catch (InterruptedException ignored) {
                Thread.currentThread().interrupt();
            }
            int code = SpringApplication.exit(applicationContext, () -> 0);
            System.exit(code);
        }, "teipress-shutdown");
        stopper.setDaemon(true);
        stopper.start();

        return ResponseEntity.ok(Map.of("status", "shutting_down"));
    }

    private boolean isLoopbackAddress(String remoteAddr) {
        if (remoteAddr == null || remoteAddr.isBlank()) {
            return false;
        }
        try {
            return InetAddress.getByName(remoteAddr).isLoopbackAddress();
        } catch (Exception e) {
            return false;
        }
    }
}
