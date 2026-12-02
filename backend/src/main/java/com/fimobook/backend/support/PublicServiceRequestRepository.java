package com.fimobook.backend.support;

import java.util.UUID;
import java.util.List;
import java.time.LocalDateTime;
import java.util.Set;

import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Repository
public class PublicServiceRequestRepository {

    public enum RequestType {
        ACCOUNT_DELETION, PRIVACY_INQUIRY
    }

    public enum Provider {
        KAKAO, GOOGLE, APPLE, LEGACY
    }

    public record AdminRequest(String requestId, String requestType, String provider, String accountIdentifier,
            String contactEmail, String message, String status, LocalDateTime createdAt,
            LocalDateTime resolvedAt, String resolutionNote) { }

    private static final Set<String> OPEN_STATUSES = Set.of("PENDING", "VERIFYING");

    private final JdbcClient jdbcClient;

    public PublicServiceRequestRepository(JdbcClient jdbcClient) {
        this.jdbcClient = jdbcClient;
    }

    public String create(RequestType type, Provider provider, String accountIdentifier,
            String contactEmail, String message) {
        String requestId = UUID.randomUUID().toString();
        jdbcClient.sql("""
                INSERT INTO public_service_requests
                    (request_id, request_type, provider, account_identifier, contact_email, message)
                VALUES (:requestId, :requestType, :provider, :accountIdentifier, :contactEmail, :message)
                """)
                .param("requestId", requestId)
                .param("requestType", type.name())
                .param("provider", provider == null ? null : provider.name())
                .param("accountIdentifier", accountIdentifier)
                .param("contactEmail", contactEmail)
                .param("message", message)
                .update();
        return requestId;
    }

    public List<AdminRequest> listOpen(int limit) {
        return jdbcClient.sql("""
                SELECT request_id, request_type, provider, account_identifier, contact_email,
                       message, status, created_at, resolved_at, resolution_note
                  FROM public_service_requests WHERE status IN ('PENDING', 'VERIFYING')
                 ORDER BY created_at ASC, request_id ASC LIMIT :limit
                """).param("limit", limit).query((rs, rowNum) -> map(rs)).list();
    }

    @Transactional
    public AdminRequest update(String requestId, String expectedStatus, String status, String resolutionNote,
            boolean accountDeletionConfirmed, long moderatorUserId) {
        if (!OPEN_STATUSES.contains(expectedStatus == null ? "" : expectedStatus)
                || !Set.of("VERIFYING", "COMPLETED", "REJECTED").contains(status == null ? "" : status)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "처리 상태가 올바르지 않습니다.");
        }
        String note = resolutionNote == null ? "" : resolutionNote.strip();
        if (note.length() > 500 || (!status.equals("VERIFYING") && note.isBlank())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "처리 결과를 1~500자로 기록해주세요.");
        }
        AdminRequest current = jdbcClient.sql("""
                SELECT request_id, request_type, provider, account_identifier, contact_email,
                       message, status, created_at, resolved_at, resolution_note
                  FROM public_service_requests WHERE request_id=:id FOR UPDATE
                """).param("id", requestId).query((rs, rowNum) -> map(rs)).optional()
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "문의 요청을 찾을 수 없습니다."));
        if (!current.status().equals(expectedStatus) || current.status().equals(status)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "다른 관리자가 처리한 요청입니다. 목록을 새로고침해주세요.");
        }
        if (status.equals("COMPLETED") && !current.status().equals("VERIFYING")) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "본인 확인과 처리 진행을 먼저 기록해주세요.");
        }
        if (status.equals("COMPLETED") && current.requestType().equals("ACCOUNT_DELETION") && !accountDeletionConfirmed) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "본인 확인과 실제 계정 삭제 완료를 확인해주세요.");
        }
        boolean resolved = !status.equals("VERIFYING");
        LocalDateTime resolvedAt = resolved ? LocalDateTime.now() : null;
        jdbcClient.sql("""
                UPDATE public_service_requests SET status=:status, resolution_note=:note,
                       handled_by_user_id=:moderator, resolved_at=:resolvedAt
                 WHERE request_id=:id
                """).param("status", status).param("note", note).param("moderator", moderatorUserId)
                .param("resolvedAt", resolvedAt).param("id", requestId).update();
        return new AdminRequest(current.requestId(), current.requestType(), current.provider(), current.accountIdentifier(),
                current.contactEmail(), current.message(), status, current.createdAt(),
                resolvedAt, note);
    }

    private AdminRequest map(java.sql.ResultSet rs) throws java.sql.SQLException {
        return new AdminRequest(rs.getString("request_id"), rs.getString("request_type"), rs.getString("provider"),
                rs.getString("account_identifier"), rs.getString("contact_email"), rs.getString("message"),
                rs.getString("status"), rs.getObject("created_at", LocalDateTime.class),
                rs.getObject("resolved_at", LocalDateTime.class), rs.getString("resolution_note"));
    }
}
