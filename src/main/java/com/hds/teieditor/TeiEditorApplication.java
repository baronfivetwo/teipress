package com.hds.teieditor;

import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.builder.SpringApplicationBuilder;

import java.io.IOException;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.util.HashMap;
import java.util.Map;

@SpringBootApplication
public class TeiEditorApplication {

	private static final int PREFERRED_DESKTOP_PORT = 8080;

	public static void main(String[] args) {
		SpringApplicationBuilder builder = new SpringApplicationBuilder(TeiEditorApplication.class);

		if (Boolean.getBoolean("tei.browser.auto-open")) {
			builder.headless(false);
		}

		if (Boolean.getBoolean("tei.desktop") && System.getProperty("server.port") == null) {
			Map<String, Object> desktopDefaults = new HashMap<>();
			desktopDefaults.put("server.port", isLoopbackPortAvailable(PREFERRED_DESKTOP_PORT) ? PREFERRED_DESKTOP_PORT : 0);
			builder.properties(desktopDefaults);
		}

		builder.run(args);
	}

	private static boolean isLoopbackPortAvailable(int port) {
		try (ServerSocket socket = new ServerSocket(port, 1, InetAddress.getLoopbackAddress())) {
			socket.setReuseAddress(true);
			return true;
		} catch (IOException e) {
			return false;
		}
	}

}
