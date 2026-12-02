package com.fimobook.backend.support;

import java.time.Instant;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.Pattern;

import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import jakarta.servlet.http.HttpServletRequest;

@RestController
@RequestMapping("/api/public-requests")
public class PublicServiceRequestController {

    public record PublicRequest(String requestType, String provider, String accountIdentifier,
            String contactEmail, String message, Boolean confirmed, String website) {
    }

    public record PublicRequestResponse(String requestId) {
    }

    private static final Pattern EMAIL = Pattern.compile("^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$");
    private static final long RATE_LIMIT_WINDOW_SECONDS = 60 * 60;
    private static final int RATE_LIMIT_COUNT = 5;

    private record RateWindow(long startedAt, int count) {
    }

    private final PublicServiceRequestRepository repository;
    private final Map<String, RateWindow> rateLimits = new ConcurrentHashMap<>();

    public PublicServiceRequestController(PublicServiceRequestRepository repository) {
        this.repository = repository;
    }

    @PostMapping
    public PublicRequestResponse create(@RequestBody PublicRequest request, HttpServletRequest servletRequest) {
        if (request.website() != null && !request.website().isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "요청을 처리할 수 없습니다.");
        }
        enforceRateLimit(clientIp(servletRequest));

        PublicServiceRequestRepository.RequestType type = requestType(request.requestType());
        String contactEmail = requiredEmail(request.contactEmail());
        String message = nullableText(request.message(), 500);
        PublicServiceRequestRepository.Provider provider = null;
        String accountIdentifier = null;

        if (type == PublicServiceRequestRepository.RequestType.ACCOUNT_DELETION) {
            if (!Boolean.TRUE.equals(request.confirmed())) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "삭제 요청 내용을 확인해주세요.");
            }
            provider = provider(request.provider());
            accountIdentifier = requiredText(request.accountIdentifier(), 255, "계정 식별 정보를 입력해주세요.");
        } else {
            message = requiredText(request.message(), 500, "문의 내용을 입력해주세요.");
        }

        return new PublicRequestResponse(repository.create(type, provider, accountIdentifier, contactEmail, message));
    }

    private void enforceRateLimit(String address) {
        long now = Instant.now().getEpochSecond();
        String key = address == null || address.isBlank() ? "unknown" : address;
        RateWindow updated = rateLimits.compute(key, (ignored, current) -> {
            if (current == null || now - current.startedAt() >= RATE_LIMIT_WINDOW_SECONDS) {
                return new RateWindow(now, 1);
            }
            return new RateWindow(current.startedAt(), current.count() + 1);
        });
        if (updated.count() > RATE_LIMIT_COUNT) {
            throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS, "잠시 후 다시 시도해주세요.");
        }
    }

    private String clientIp(HttpServletRequest request) {
        String forwarded = request.getHeader("X-Forwarded-For");
        if (forwarded != null && !forwarded.isBlank()) {
            String first = forwarded.split(",", 2)[0].trim();
            if (!first.isBlank() && first.length() <= 64) return first;
        }
        return request.getRemoteAddr();
    }

    private PublicServiceRequestRepository.RequestType requestType(String value) {
        try {
            return PublicServiceRequestRepository.RequestType.valueOf(normalize(value));
        } catch (IllegalArgumentException exception) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "지원하지 않는 요청 유형입니다.");
        }
    }

    private PublicServiceRequestRepository.Provider provider(String value) {
        try {
            return PublicServiceRequestRepository.Provider.valueOf(normalize(value));
        } catch (IllegalArgumentException exception) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "로그인 방식을 선택해주세요.");
        }
    }

    private String requiredEmail(String value) {
        String normalized = requiredText(value, 255, "연락받을 이메일을 입력해주세요.").toLowerCase();
        if (!EMAIL.matcher(normalized).matches()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "이메일 형식을 확인해주세요.");
        }
        return normalized;
    }

    private String requiredText(String value, int maximumLength, String message) {
        String normalized = nullableText(value, maximumLength);
        if (normalized == null) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, message);
        return normalized;
    }

    private String nullableText(String value, int maximumLength) {
        if (value == null || value.isBlank()) return null;
        String normalized = value.trim().replaceAll("\\s+", " ");
        if (normalized.length() > maximumLength) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "입력값이 너무 깁니다.");
        }
        return normalized;
    }

    private String normalize(String value) {
        return value == null ? "" : value.trim().toUpperCase();
    }
}
