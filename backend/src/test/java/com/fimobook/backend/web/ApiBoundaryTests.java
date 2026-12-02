package com.fimobook.backend.web;

import static org.assertj.core.api.Assertions.assertThat;

import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicReference;

import org.junit.jupiter.api.Test;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.web.HttpMediaTypeNotAcceptableException;
import org.springframework.web.HttpMediaTypeNotSupportedException;
import org.springframework.web.HttpRequestMethodNotSupportedException;
import org.springframework.web.multipart.MaxUploadSizeExceededException;

class ApiBoundaryTests {

    private final ApiExceptionHandler handler = new ApiExceptionHandler();

    @Test
    void protocolErrorsUseStableSanitizedResponses() {
        var unsupportedMedia = handler.unsupportedMediaType(new HttpMediaTypeNotSupportedException(
                MediaType.TEXT_PLAIN, List.of(MediaType.APPLICATION_JSON)));
        var methodNotAllowed = handler.methodNotAllowed(
                new HttpRequestMethodNotSupportedException("PATCH", List.of("GET")));
        var notAcceptable = handler.notAcceptable(
                new HttpMediaTypeNotAcceptableException(List.of(MediaType.APPLICATION_JSON)));
        var payloadTooLarge = handler.payloadTooLarge(new MaxUploadSizeExceededException(1));
        var conflict = handler.conflict(new DataIntegrityViolationException("secret database constraint"));

        assertError(unsupportedMedia, HttpStatus.UNSUPPORTED_MEDIA_TYPE, "UNSUPPORTED_MEDIA_TYPE");
        assertError(methodNotAllowed, HttpStatus.METHOD_NOT_ALLOWED, "METHOD_NOT_ALLOWED");
        assertError(notAcceptable, HttpStatus.NOT_ACCEPTABLE, "NOT_ACCEPTABLE");
        assertError(payloadTooLarge, HttpStatus.PAYLOAD_TOO_LARGE, "PAYLOAD_TOO_LARGE");
        assertError(conflict, HttpStatus.CONFLICT, "CONFLICT");
        assertThat(conflict.getBody().message()).doesNotContain("secret", "constraint");
    }

    @Test
    void mutationBodyIsReplayedForTheController() throws Exception {
        var request = new MockHttpServletRequest();
        request.setMethod("POST");
        request.setRequestURI("/api/test");
        request.setRemoteAddr("127.0.0.1");
        request.setContentType(MediaType.APPLICATION_JSON_VALUE);
        request.setContent("{\"value\":1}".getBytes(StandardCharsets.UTF_8));
        var response = new MockHttpServletResponse();
        var downstreamBody = new AtomicReference<String>();

        new PublicApiGuardFilter().doFilter(request, response, (wrappedRequest, ignored) ->
                downstreamBody.set(new String(wrappedRequest.getInputStream().readAllBytes(), StandardCharsets.UTF_8)));

        assertThat(response.getStatus()).isEqualTo(HttpStatus.OK.value());
        assertThat(downstreamBody.get()).isEqualTo("{\"value\":1}");
    }

    @Test
    void oversizedChunkedMutationIsRejectedBeforeTheController() throws Exception {
        byte[] oversized = new byte[256 * 1024 + 1];
        var request = new UnknownLengthRequest();
        request.setMethod("POST");
        request.setRequestURI("/api/test");
        request.setRemoteAddr("127.0.0.2");
        request.setContentType(MediaType.APPLICATION_JSON_VALUE);
        request.setContent(oversized);
        var response = new MockHttpServletResponse();
        var invoked = new AtomicBoolean(false);

        new PublicApiGuardFilter().doFilter(request, response, (ignoredRequest, ignoredResponse) -> invoked.set(true));

        assertThat(response.getStatus()).isEqualTo(HttpStatus.PAYLOAD_TOO_LARGE.value());
        assertThat(response.getContentAsString()).contains("PAYLOAD_TOO_LARGE").doesNotContain("Exception");
        assertThat(invoked).isFalse();
    }

    private void assertError(
            org.springframework.http.ResponseEntity<ApiExceptionHandler.ApiError> response,
            HttpStatus expectedStatus,
            String expectedCode) {
        assertThat(response.getStatusCode()).isEqualTo(expectedStatus);
        assertThat(response.getBody()).isNotNull();
        assertThat(response.getBody().code()).isEqualTo(expectedCode);
        assertThat(response.getBody().message()).isNotBlank();
    }

    private static final class UnknownLengthRequest extends MockHttpServletRequest {
        @Override
        public int getContentLength() {
            return -1;
        }

        @Override
        public long getContentLengthLong() {
            return -1;
        }
    }
}
