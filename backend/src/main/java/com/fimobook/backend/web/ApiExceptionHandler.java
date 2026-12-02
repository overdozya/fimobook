package com.fimobook.backend.web;

import com.fimobook.backend.community.CommunityWriteLimitException;
import com.fimobook.backend.squad.SquadConflictException;

import jakarta.servlet.http.HttpServletRequest;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.validation.BindException;
import org.springframework.web.HttpMediaTypeNotAcceptableException;
import org.springframework.web.HttpMediaTypeNotSupportedException;
import org.springframework.web.HttpRequestMethodNotSupportedException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.MissingRequestHeaderException;
import org.springframework.web.bind.MissingServletRequestParameterException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.multipart.MaxUploadSizeExceededException;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.servlet.NoHandlerFoundException;
import org.springframework.web.servlet.resource.NoResourceFoundException;

@RestControllerAdvice
public class ApiExceptionHandler {

    public record ApiError(String code, String message) {
    }

    public record LimitedApiError(String code, String message, long retryAfterSeconds) { }

    @ExceptionHandler(SquadConflictException.class)
    ResponseEntity<ApiError> squadConflict(SquadConflictException exception) {
        return ResponseEntity.status(HttpStatus.CONFLICT).body(new ApiError("SQUAD_CONFLICT", exception.getMessage()));
    }

    @ExceptionHandler(CommunityWriteLimitException.class)
    ResponseEntity<LimitedApiError> communityWriteLimit(CommunityWriteLimitException exception) {
        return ResponseEntity.status(HttpStatus.TOO_MANY_REQUESTS)
                .header("Retry-After", Long.toString(exception.retryAfterSeconds()))
                .body(new LimitedApiError(exception.code(), exception.getReason(), exception.retryAfterSeconds()));
    }

    private static final Logger log = LoggerFactory.getLogger(ApiExceptionHandler.class);

    @ExceptionHandler(ResponseStatusException.class)
    ResponseEntity<ApiError> responseStatus(ResponseStatusException exception) {
        HttpStatus status = HttpStatus.resolve(exception.getStatusCode().value());
        if (status == null) status = HttpStatus.INTERNAL_SERVER_ERROR;
        String message = exception.getReason();
        if (message == null || message.isBlank() || status.is5xxServerError()) {
            message = defaultMessage(status);
        }
        return ResponseEntity.status(status).body(new ApiError(code(status), message));
    }

    @ExceptionHandler({NoResourceFoundException.class, NoHandlerFoundException.class})
    ResponseEntity<ApiError> notFound(Exception exception) {
        return error(HttpStatus.NOT_FOUND);
    }

    @ExceptionHandler(HttpRequestMethodNotSupportedException.class)
    ResponseEntity<ApiError> methodNotAllowed(HttpRequestMethodNotSupportedException exception) {
        return error(HttpStatus.METHOD_NOT_ALLOWED);
    }

    @ExceptionHandler(HttpMediaTypeNotSupportedException.class)
    ResponseEntity<ApiError> unsupportedMediaType(HttpMediaTypeNotSupportedException exception) {
        return error(HttpStatus.UNSUPPORTED_MEDIA_TYPE);
    }

    @ExceptionHandler(HttpMediaTypeNotAcceptableException.class)
    ResponseEntity<ApiError> notAcceptable(HttpMediaTypeNotAcceptableException exception) {
        return error(HttpStatus.NOT_ACCEPTABLE);
    }

    @ExceptionHandler(MaxUploadSizeExceededException.class)
    ResponseEntity<ApiError> payloadTooLarge(MaxUploadSizeExceededException exception) {
        return error(HttpStatus.PAYLOAD_TOO_LARGE);
    }

    @ExceptionHandler(DataIntegrityViolationException.class)
    ResponseEntity<ApiError> conflict(DataIntegrityViolationException exception) {
        return error(HttpStatus.CONFLICT);
    }

    @ExceptionHandler({
            HttpMessageNotReadableException.class,
            MissingServletRequestParameterException.class,
            MissingRequestHeaderException.class,
            MethodArgumentTypeMismatchException.class,
            MethodArgumentNotValidException.class,
            BindException.class,
            IllegalArgumentException.class
    })
    ResponseEntity<ApiError> badRequest(Exception exception) {
        return ResponseEntity.badRequest().body(new ApiError("INVALID_REQUEST", "입력 내용을 확인해주세요."));
    }

    @ExceptionHandler(Exception.class)
    ResponseEntity<ApiError> unexpected(Exception exception, HttpServletRequest request) {
        log.error("Unhandled API error: {} {} ({})", request.getMethod(), request.getRequestURI(),
                exception.getClass().getSimpleName(), exception);
        return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                .body(new ApiError("INTERNAL_ERROR", "잠시 후 다시 시도해주세요."));
    }

    private String code(HttpStatus status) {
        return switch (status) {
            case BAD_REQUEST -> "INVALID_REQUEST";
            case UNAUTHORIZED -> "AUTHENTICATION_REQUIRED";
            case FORBIDDEN -> "ACCESS_DENIED";
            case NOT_FOUND -> "NOT_FOUND";
            case METHOD_NOT_ALLOWED -> "METHOD_NOT_ALLOWED";
            case NOT_ACCEPTABLE -> "NOT_ACCEPTABLE";
            case CONFLICT -> "CONFLICT";
            case PAYLOAD_TOO_LARGE -> "PAYLOAD_TOO_LARGE";
            case UNSUPPORTED_MEDIA_TYPE -> "UNSUPPORTED_MEDIA_TYPE";
            case TOO_MANY_REQUESTS -> "TOO_MANY_REQUESTS";
            case SERVICE_UNAVAILABLE -> "SERVICE_UNAVAILABLE";
            default -> status.is5xxServerError() ? "INTERNAL_ERROR" : "REQUEST_FAILED";
        };
    }

    private String defaultMessage(HttpStatus status) {
        return switch (status) {
            case BAD_REQUEST -> "입력 내용을 확인해주세요.";
            case UNAUTHORIZED -> "로그인이 필요합니다.";
            case FORBIDDEN -> "이 요청을 처리할 권한이 없습니다.";
            case NOT_FOUND -> "요청한 정보를 찾을 수 없습니다.";
            case METHOD_NOT_ALLOWED -> "지원하지 않는 요청 방식입니다.";
            case NOT_ACCEPTABLE -> "지원하지 않는 응답 형식입니다.";
            case CONFLICT -> "현재 상태에서는 요청을 처리할 수 없습니다.";
            case PAYLOAD_TOO_LARGE -> "입력한 내용이 너무 큽니다.";
            case UNSUPPORTED_MEDIA_TYPE -> "지원하지 않는 입력 형식입니다.";
            case TOO_MANY_REQUESTS -> "요청이 너무 많습니다. 잠시 후 다시 시도해주세요.";
            case SERVICE_UNAVAILABLE -> "서비스가 일시적으로 원활하지 않습니다. 잠시 후 다시 시도해주세요.";
            default -> status.is5xxServerError() ? "잠시 후 다시 시도해주세요." : "요청을 처리하지 못했습니다.";
        };
    }

    private ResponseEntity<ApiError> error(HttpStatus status) {
        return ResponseEntity.status(status).body(new ApiError(code(status), defaultMessage(status)));
    }
}
