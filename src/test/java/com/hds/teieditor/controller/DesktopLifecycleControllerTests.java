package com.hds.teieditor.controller;

import jakarta.servlet.http.HttpServletRequest;
import org.junit.jupiter.api.Test;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;

import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class DesktopLifecycleControllerTests {

    @Test
    void reportsNonDesktopAndRejectsShutdownWhenDesktopModeIsDisabled() {
        ConfigurableApplicationContext ctx = mock(ConfigurableApplicationContext.class);
        DesktopLifecycleController controller = new DesktopLifecycleController(ctx, false);

        Map<String, Object> info = controller.appInfo();
        assertThat(info).containsEntry("desktop", false);
        assertThat(info).containsEntry("canShutdown", false);

        HttpServletRequest loopbackReq = mock(HttpServletRequest.class);
        when(loopbackReq.getRemoteAddr()).thenReturn("127.0.0.1");

        ResponseEntity<Map<String, String>> response = controller.shutdown(loopbackReq);
        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
    }

    @Test
    void rejectsNonLoopbackShutdownEvenInDesktopMode() {
        ConfigurableApplicationContext ctx = mock(ConfigurableApplicationContext.class);
        DesktopLifecycleController controller = new DesktopLifecycleController(ctx, true);

        Map<String, Object> info = controller.appInfo();
        assertThat(info).containsEntry("desktop", true);
        assertThat(info).containsEntry("canShutdown", true);

        HttpServletRequest remoteReq = mock(HttpServletRequest.class);
        when(remoteReq.getRemoteAddr()).thenReturn("192.168.1.42");

        ResponseEntity<Map<String, String>> response = controller.shutdown(remoteReq);
        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
    }
}
