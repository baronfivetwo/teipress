package com.hds.teieditor.config;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.boot.web.server.context.WebServerApplicationContext;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;

import java.awt.Desktop;
import java.awt.GraphicsEnvironment;
import java.io.IOException;
import java.net.URI;
import java.util.Locale;

@Component
@ConditionalOnProperty(name = "tei.browser.auto-open", havingValue = "true")
public class BrowserLauncher {

    private static final Logger log = LoggerFactory.getLogger(BrowserLauncher.class);

    @EventListener(ApplicationReadyEvent.class)
    public void onApplicationReady(ApplicationReadyEvent event) {
        int port = resolvePort(event);
        String url = "http://localhost:" + port;
        log.info("TeiPress ready at {}", url);

        if (tryDesktopBrowse(url)) {
            return;
        }
        tryOsBrowserCommand(url);
    }

    private int resolvePort(ApplicationReadyEvent event) {
        if (event.getApplicationContext() instanceof WebServerApplicationContext webContext) {
            int port = webContext.getWebServer().getPort();
            if (port > 0) {
                return port;
            }
        }
        return event.getApplicationContext()
            .getEnvironment()
            .getProperty("local.server.port", Integer.class, 8080);
    }

    private boolean tryDesktopBrowse(String url) {
        if (GraphicsEnvironment.isHeadless() || !Desktop.isDesktopSupported()) {
            return false;
        }
        Desktop desktop = Desktop.getDesktop();
        if (!desktop.isSupported(Desktop.Action.BROWSE)) {
            return false;
        }
        try {
            desktop.browse(URI.create(url));
            return true;
        } catch (IOException | UnsupportedOperationException e) {
            log.debug("Desktop.browse failed, falling back to OS launcher: {}", e.getMessage());
            return false;
        }
    }

    private void tryOsBrowserCommand(String url) {
        String os = System.getProperty("os.name", "").toLowerCase(Locale.ROOT);
        ProcessBuilder pb;
        if (os.contains("mac")) {
            pb = new ProcessBuilder("open", url);
        } else if (os.contains("win")) {
            pb = new ProcessBuilder("rundll32", "url.dll,FileProtocolHandler", url);
        } else {
            pb = new ProcessBuilder("xdg-open", url);
        }

        try {
            pb.start();
        } catch (IOException e) {
            log.warn("Could not auto-launch browser. Open {} manually.", url);
        }
    }
}
