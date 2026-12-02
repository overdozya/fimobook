package com.fimobook.backend.web;

import java.io.BufferedReader;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;

import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ReadListener;
import jakarta.servlet.ServletException;
import jakarta.servlet.ServletInputStream;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletRequestWrapper;
import jakarta.servlet.http.HttpServletResponse;

@Component
public class PublicApiGuardFilter extends OncePerRequestFilter {

    private static final long MAX_MUTATION_BODY_BYTES = 256 * 1024;
    private static final ConcurrentHashMap<String, AtomicInteger> COUNTERS = new ConcurrentHashMap<>();

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        String method = request.getMethod();
        String path = request.getRequestURI();
        boolean mutation = !"GET".equals(method) && !"HEAD".equals(method) && !"OPTIONS".equals(method);

        if (mutation && path.startsWith("/api/")) {
            if (request.getContentLengthLong() > MAX_MUTATION_BODY_BYTES) {
                writeError(response, 413, "PAYLOAD_TOO_LARGE", "입력한 내용이 너무 큽니다.");
                return;
            }
            byte[] body = request.getInputStream().readNBytes((int) MAX_MUTATION_BODY_BYTES + 1);
            if (body.length > MAX_MUTATION_BODY_BYTES) {
                writeError(response, 413, "PAYLOAD_TOO_LARGE", "입력한 내용이 너무 큽니다.");
                return;
            }
            request = new CachedBodyRequest(request, body);
        }

        String ip = clientIp(request);
        if (path.startsWith("/api/auth/social/") && !allow(ip, "social-auth", 20, 600)) {
            writeError(response, 429, "TOO_MANY_REQUESTS", "로그인 요청이 너무 많습니다. 잠시 후 다시 시도해주세요.");
            return;
        }
        if (path.equals("/api/auth/legacy/login") && !allow(ip, "legacy-auth", 10, 600)) {
            writeError(response, 429, "TOO_MANY_REQUESTS", "로그인 요청이 너무 많습니다. 잠시 후 다시 시도해주세요.");
            return;
        }
        if (path.equals("/api/auth/refresh") && !allow(ip, "refresh-auth", 60, 600)) {
            writeError(response, 429, "TOO_MANY_REQUESTS", "요청이 너무 많습니다. 잠시 후 다시 시도해주세요.");
            return;
        }
        if (mutation && path.startsWith("/api/") && !allow(ip, "api-mutation", 240, 60)) {
            writeError(response, 429, "TOO_MANY_REQUESTS", "요청이 너무 많습니다. 잠시 후 다시 시도해주세요.");
            return;
        }
        chain.doFilter(request, response);
    }

    private boolean allow(String ip, String group, int limit, long windowSeconds) {
        long window = Instant.now().getEpochSecond() / windowSeconds;
        if (COUNTERS.size() > 20_000) COUNTERS.clear();
        return COUNTERS.computeIfAbsent(group + ':' + window + ':' + ip, ignored -> new AtomicInteger())
                .incrementAndGet() <= limit;
    }

    private String clientIp(HttpServletRequest request) {
        String address = request.getRemoteAddr();
        return address == null || address.isBlank() ? "unknown" : address;
    }

    private void writeError(HttpServletResponse response, int status, String code, String message) throws IOException {
        response.setStatus(status);
        response.setCharacterEncoding(StandardCharsets.UTF_8.name());
        response.setContentType(MediaType.APPLICATION_JSON_VALUE);
        response.getWriter().write("{\"code\":\"" + code + "\",\"message\":\"" + message + "\"}");
    }

    private static final class CachedBodyRequest extends HttpServletRequestWrapper {
        private final byte[] body;

        private CachedBodyRequest(HttpServletRequest request, byte[] body) {
            super(request);
            this.body = body;
        }

        @Override
        public ServletInputStream getInputStream() {
            return new CachedBodyServletInputStream(body);
        }

        @Override
        public BufferedReader getReader() {
            String encoding = getCharacterEncoding();
            return new BufferedReader(new InputStreamReader(getInputStream(),
                    encoding == null ? StandardCharsets.UTF_8 : java.nio.charset.Charset.forName(encoding)));
        }

        @Override
        public int getContentLength() {
            return body.length;
        }

        @Override
        public long getContentLengthLong() {
            return body.length;
        }
    }

    private static final class CachedBodyServletInputStream extends ServletInputStream {
        private final ByteArrayInputStream input;

        private CachedBodyServletInputStream(byte[] body) {
            this.input = new ByteArrayInputStream(body);
        }

        @Override
        public int read() {
            return input.read();
        }

        @Override
        public int read(byte[] buffer, int offset, int length) {
            return input.read(buffer, offset, length);
        }

        @Override
        public boolean isFinished() {
            return input.available() == 0;
        }

        @Override
        public boolean isReady() {
            return true;
        }

        @Override
        public void setReadListener(ReadListener readListener) {
            if (readListener == null) return;
            try {
                if (!isFinished()) readListener.onDataAvailable();
                if (isFinished()) readListener.onAllDataRead();
            } catch (IOException exception) {
                readListener.onError(exception);
            }
        }
    }
}
