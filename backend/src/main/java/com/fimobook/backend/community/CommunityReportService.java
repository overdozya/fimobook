package com.fimobook.backend.community;

import java.util.Locale;
import java.util.Set;

import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
public class CommunityReportService {
    public enum Target {
        POST("community_posts", "community_post_reports", "post_id"),
        COMMENT("community_comments", "community_comment_reports", "comment_id"),
        REVIEW("reviews", "review_reports", "review_id"),
        USER("users", "community_user_reports", "reported_user_id");

        final String table;
        final String reports;
        final String foreignKey;
        Target(String table, String reports, String foreignKey) {
            this.table = table; this.reports = reports; this.foreignKey = foreignKey;
        }
    }

    public record Status(boolean reported, int reportCount, boolean hidden) { }
    private static final Set<String> REASONS = Set.of("ABUSE", "HATE", "THREAT_PRIVACY", "SPAM", "ILLEGAL", "OTHER");
    private final JdbcClient jdbc;
    private final CommunityWriteGuard guard;

    public CommunityReportService(JdbcClient jdbc, CommunityWriteGuard guard) {
        this.jdbc = jdbc; this.guard = guard;
    }

    @Transactional
    public Status report(Target target, long targetId, long reporterUserId, String rawReason, String rawDetails) {
        String reason = rawReason == null ? "" : rawReason.trim().toUpperCase(Locale.ROOT);
        if (!REASONS.contains(reason)) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "신고 사유를 선택해주세요.");
        String details = rawDetails == null ? "" : rawDetails.strip();
        if (details.length() > 500) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "신고 설명은 500자 이내로 입력해주세요.");
        if (target == Target.USER) {
            lockReportUser(Math.min(reporterUserId, targetId), reporterUserId);
            lockReportUser(Math.max(reporterUserId, targetId), reporterUserId);
        } else {
            guard.lockUser(reporterUserId);
        }
        // Serialize reporters on the target so the fifth concurrent report hides
        // the content exactly once, without extending an existing hidden period.
        long authorId = jdbc.sql("SELECT " + (target == Target.USER ? "id" : "user_id")
                        + " FROM " + target.table + " WHERE id=:id FOR UPDATE")
                .param("id", targetId).query(Long.class).optional()
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "신고할 대상을 찾을 수 없습니다."));
        if (authorId == reporterUserId) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "본인의 콘텐츠나 계정은 신고할 수 없습니다.");
        boolean alreadyReported = jdbc.sql("SELECT COUNT(*) > 0 FROM " + target.reports
                        + " WHERE " + target.foreignKey + "=:id AND reporter_user_id=:userId")
                .param("id", targetId).param("userId", reporterUserId).query(Boolean.class).single();
        if (!alreadyReported) {
            guard.record(reporterUserId, CommunityWriteGuard.Action.REPORT, null);
            jdbc.sql("INSERT INTO " + target.reports + " (" + target.foreignKey + ", reporter_user_id, reason, details)"
                            + " VALUES (:id, :userId, :reason, :details)")
                    .param("id", targetId).param("userId", reporterUserId)
                    .param("reason", reason).param("details", details).update();
        }
        int count = jdbc.sql("SELECT COUNT(*) FROM " + target.reports
                        + " WHERE " + target.foreignKey + "=:id AND status='PENDING'")
                .param("id", targetId).query(Integer.class).single();
        if (!alreadyReported && target != Target.USER && count >= 5) {
            jdbc.sql("UPDATE " + target.table
                            + " SET moderation_status='TEMP_HIDDEN', hidden_until=DATE_ADD(UTC_TIMESTAMP(), INTERVAL 24 HOUR)"
                            + " WHERE id=:id AND (moderation_status='VISIBLE'"
                            + " OR (moderation_status='TEMP_HIDDEN' AND hidden_until<=UTC_TIMESTAMP()))")
                    .param("id", targetId).update();
        }
        boolean hidden = target != Target.USER && jdbc.sql("SELECT moderation_status='REMOVED'"
                        + " OR (moderation_status='TEMP_HIDDEN' AND hidden_until>UTC_TIMESTAMP()) FROM " + target.table + " WHERE id=:id")
                .param("id", targetId).query(Boolean.class).single();
        return new Status(!alreadyReported, count, hidden);
    }

    private void lockReportUser(long id, long reporterId) {
        jdbc.sql("SELECT id FROM users WHERE id=:id FOR UPDATE").param("id", id)
                .query(Long.class).optional().orElseThrow(() -> new ResponseStatusException(
                        id == reporterId ? HttpStatus.UNAUTHORIZED : HttpStatus.NOT_FOUND,
                        id == reporterId ? "로그인이 필요합니다." : "신고할 대상을 찾을 수 없습니다."));
    }
}
