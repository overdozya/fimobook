package com.fimobook.backend.community;

import java.time.LocalDateTime;
import java.util.List;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

@Repository
public class ModerationRepository {

    public record Item(String type, long targetId, String authorName, String preview,
            String reason, String details, int reportCount, LocalDateTime reportedAt) {
    }

    private final JdbcClient jdbcClient;

    public ModerationRepository(JdbcClient jdbcClient) {
        this.jdbcClient = jdbcClient;
    }

    public List<Item> pending(int limit) {
        return jdbcClient.sql("""
                SELECT report_type, target_id, author_name, preview, reason, details,
                       report_count, reported_at
                  FROM (
                    SELECT 'POST' AS report_type, p.id AS target_id, u.display_name AS author_name,
                           CONCAT(p.title, ' · ', LEFT(p.content, 120)) AS preview,
                           GROUP_CONCAT(DISTINCT r.reason ORDER BY r.reason SEPARATOR ', ') AS reason,
                           GROUP_CONCAT(NULLIF(r.details, '') ORDER BY r.created_at SEPARATOR '\n') AS details,
                           COUNT(*) AS report_count, MIN(r.created_at) AS reported_at
                      FROM community_post_reports r
                      JOIN community_posts p ON p.id=r.post_id
                      JOIN users u ON u.id=p.user_id
                     WHERE r.status='PENDING'
                     GROUP BY p.id, u.display_name, p.title, p.content
                    UNION ALL
                    SELECT 'COMMENT', c.id, u.display_name, LEFT(c.content, 140),
                           GROUP_CONCAT(DISTINCT r.reason ORDER BY r.reason SEPARATOR ', '),
                           GROUP_CONCAT(NULLIF(r.details, '') ORDER BY r.created_at SEPARATOR '\n'),
                           COUNT(*), MIN(r.created_at)
                      FROM community_comment_reports r
                      JOIN community_comments c ON c.id=r.comment_id
                      JOIN users u ON u.id=c.user_id
                     WHERE r.status='PENDING'
                     GROUP BY c.id, u.display_name, c.content
                    UNION ALL
                    SELECT 'REVIEW', review.id, u.display_name, LEFT(review.content, 140),
                           GROUP_CONCAT(DISTINCT r.reason ORDER BY r.reason SEPARATOR ', '),
                           GROUP_CONCAT(NULLIF(r.details, '') ORDER BY r.created_at SEPARATOR '\n'),
                           COUNT(*), MIN(r.created_at)
                      FROM review_reports r
                      JOIN reviews review ON review.id=r.review_id
                      JOIN users u ON u.id=review.user_id
                     WHERE r.status='PENDING'
                     GROUP BY review.id, u.display_name, review.content
                    UNION ALL
                    SELECT 'USER', reported.id, reported.display_name, '사용자 신고',
                           GROUP_CONCAT(DISTINCT r.reason ORDER BY r.reason SEPARATOR ', '),
                           GROUP_CONCAT(NULLIF(r.details, '') ORDER BY r.created_at SEPARATOR '\n'),
                           COUNT(*), MIN(r.created_at)
                      FROM community_user_reports r
                      JOIN users reported ON reported.id=r.reported_user_id
                     WHERE r.status='PENDING'
                     GROUP BY reported.id, reported.display_name
                  ) reports
                 ORDER BY report_count DESC, reported_at ASC
                 LIMIT :limit
                """).param("limit", limit).query((rs, rowNum) -> new Item(
                        rs.getString("report_type"), rs.getLong("target_id"), rs.getString("author_name"),
                        rs.getString("preview"), rs.getString("reason"), rs.getString("details"), rs.getInt("report_count"),
                        rs.getObject("reported_at", LocalDateTime.class))).list();
    }

    @Transactional
    public void decide(String type, long targetId, String decision, long moderatorUserId) {
        CommunityReportService.Target target;
        try { target = CommunityReportService.Target.valueOf(type); }
        catch (IllegalArgumentException exception) { throw new org.springframework.web.server.ResponseStatusException(
                org.springframework.http.HttpStatus.BAD_REQUEST, "신고 처리 요청이 올바르지 않습니다."); }
        jdbcClient.sql("SELECT id FROM " + target.table + " WHERE id=:id FOR UPDATE")
                .param("id", targetId).query(Long.class).optional().orElseThrow(() ->
                        new org.springframework.web.server.ResponseStatusException(org.springframework.http.HttpStatus.NOT_FOUND, "신고 대상을 찾을 수 없습니다."));
        int pending = jdbcClient.sql("SELECT COUNT(*) FROM " + target.reports + " WHERE " + target.foreignKey + "=:id AND status='PENDING'")
                .param("id", targetId).query(Integer.class).single();
        if (pending == 0) throw new org.springframework.web.server.ResponseStatusException(
                org.springframework.http.HttpStatus.CONFLICT, "이미 처리된 신고입니다. 신고함을 새로고침해주세요.");
        boolean remove = "REMOVE".equals(decision);
        switch (type) {
            case "POST" -> {
                jdbcClient.sql("UPDATE community_posts SET moderation_status=:status, hidden_until=NULL WHERE id=:id")
                        .param("status", remove ? "REMOVED" : "VISIBLE").param("id", targetId).update();
                resolve("community_post_reports", "post_id", targetId, remove);
            }
            case "COMMENT" -> {
                jdbcClient.sql("UPDATE community_comments SET moderation_status=:status, hidden_until=NULL WHERE id=:id")
                        .param("status", remove ? "REMOVED" : "VISIBLE").param("id", targetId).update();
                resolve("community_comment_reports", "comment_id", targetId, remove);
            }
            case "REVIEW" -> {
                jdbcClient.sql("UPDATE reviews SET moderation_status=:status, hidden_until=NULL WHERE id=:id")
                        .param("status", remove ? "REMOVED" : "VISIBLE").param("id", targetId).update();
                resolve("review_reports", "review_id", targetId, remove);
            }
            case "USER" -> {
                if (remove) {
                    jdbcClient.sql("UPDATE users SET community_suspended_until=DATE_ADD(UTC_TIMESTAMP(), INTERVAL 7 DAY) WHERE id=:id")
                            .param("id", targetId).update();
                }
                resolve("community_user_reports", "reported_user_id", targetId, remove);
            }
            default -> throw new IllegalArgumentException("Unknown moderation type");
        }
        jdbcClient.sql("""
                INSERT INTO moderation_actions (target_type, target_id, decision, moderator_user_id)
                VALUES (:type, :targetId, :decision, :moderatorUserId)
                """)
                .param("type", type)
                .param("targetId", targetId)
                .param("decision", decision)
                .param("moderatorUserId", moderatorUserId)
                .update();
    }

    private void resolve(String table, String idColumn, long targetId, boolean accepted) {
        jdbcClient.sql("UPDATE " + table + " SET status=:status WHERE " + idColumn + "=:id AND status='PENDING'")
                .param("status", accepted ? "RESOLVED" : "REJECTED").param("id", targetId).update();
    }
}
