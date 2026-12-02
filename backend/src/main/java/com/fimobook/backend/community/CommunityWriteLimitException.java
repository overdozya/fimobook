package com.fimobook.backend.community;

import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

public class CommunityWriteLimitException extends ResponseStatusException {
    private final String code;
    private final long retryAfterSeconds;

    public CommunityWriteLimitException(String code, String message, long retryAfterSeconds) {
        super(HttpStatus.TOO_MANY_REQUESTS, message);
        this.code = code;
        this.retryAfterSeconds = Math.max(1, retryAfterSeconds);
    }

    public String code() { return code; }
    public long retryAfterSeconds() { return retryAfterSeconds; }
}
