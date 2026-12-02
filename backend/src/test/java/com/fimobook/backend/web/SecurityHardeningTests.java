package com.fimobook.backend.web;

import com.fimobook.backend.auth.JwtService;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.nio.charset.StandardCharsets;
import java.util.Base64;

import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

import jakarta.servlet.http.HttpServletRequest;
import tools.jackson.databind.json.JsonMapper;

class SecurityHardeningTests {

    @Test
    void accessTokenDoesNotContainEmail() throws Exception {
        JsonMapper mapper = JsonMapper.builder().build();
        JwtService service = new JwtService("test-secret-that-is-longer-than-thirty-two-characters", 3600, mapper);

        String token = service.create(42);
        String payload = new String(Base64.getUrlDecoder().decode(token.split("\\.")[1]), StandardCharsets.UTF_8);

        assertThat(payload).doesNotContain("email");
        assertThat(service.verify(token).userId()).isEqualTo(42);
    }

    @Test
    void unexpectedExceptionsNeverExposeInternalMessage() {
        HttpServletRequest request = mock(HttpServletRequest.class);
        when(request.getMethod()).thenReturn("GET");
        when(request.getRequestURI()).thenReturn("/api/test");

        var response = new ApiExceptionHandler().unexpected(
                new IllegalStateException("jdbc:mariadb://secret-host/fimobook password=secret"), request);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.INTERNAL_SERVER_ERROR);
        assertThat(response.getBody().message()).isEqualTo("잠시 후 다시 시도해주세요.");
        assertThat(response.getBody().message()).doesNotContain("jdbc", "secret", "IllegalStateException");
    }
}
