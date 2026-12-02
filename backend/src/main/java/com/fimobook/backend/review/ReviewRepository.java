package com.fimobook.backend.review;

import com.fimobook.backend.community.CommunityReportService;
import com.fimobook.backend.community.CommunityWriteGuard;
import com.fimobook.backend.profile.UserLevelSql;
import com.fimobook.backend.web.AssetUrlResolver;

import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

@Repository
public class ReviewRepository {

    private static final String PUBLICLY_VISIBLE = """
            (r.moderation_status='VISIBLE'
             OR (r.moderation_status='TEMP_HIDDEN' AND r.hidden_until <= UTC_TIMESTAMP()))
            """;

    public record Review(long id, long userId, String authorName, int authorLevel, long cid, int rating,
            String content, int likes, int dislikes, Instant createdAt, Instant updatedAt) {
    }

    public record RecentReview(long id, long userId, String authorName, int authorLevel, long cid,
            String playerName, String classCode, String classImageUrl, int ovr, String position, int rating, String content,
            int likes, int dislikes, Instant createdAt) {
    }

    public record ReportStatus(boolean reported, int reportCount, boolean hidden) {
    }

    private static final String SELECT = """
            SELECT r.id, r.user_id, u.display_name, %s AS author_level, r.cid, r.rating, r.content,
                   r.likes, r.dislikes, r.created_at, r.updated_at
              FROM reviews r
              JOIN users u ON u.id = r.user_id
            """.formatted(UserLevelSql.expression("u"));

    private final JdbcClient jdbcClient;
    private final AssetUrlResolver assetUrlResolver;
    private final CommunityWriteGuard writeGuard;
    private final CommunityReportService reportService;

    public ReviewRepository(JdbcClient jdbcClient, AssetUrlResolver assetUrlResolver,
            CommunityWriteGuard writeGuard, CommunityReportService reportService) {
        this.jdbcClient = jdbcClient;
        this.assetUrlResolver = assetUrlResolver;
        this.writeGuard = writeGuard;
        this.reportService = reportService;
    }

    public List<Review> findByCid(long cid, Long viewerUserId) {
        String blockedFilter = viewerUserId == null ? "" : """
                 AND NOT EXISTS(
                     SELECT 1 FROM community_user_blocks user_block
                      WHERE user_block.blocker_user_id=:viewerUserId
                        AND user_block.blocked_user_id=r.user_id
                 )
                """;
        var query = jdbcClient.sql(SELECT + " WHERE r.cid = :cid AND " + PUBLICLY_VISIBLE
                + blockedFilter + " ORDER BY r.created_at DESC").param("cid", cid);
        if (viewerUserId != null) query = query.param("viewerUserId", viewerUserId);
        return query.query(this::map).list();
    }

    public List<RecentReview> findRecent(int limit, Long viewerUserId) {
        String blockedFilter = viewerUserId == null ? "" : """
                   AND NOT EXISTS(
                       SELECT 1 FROM community_user_blocks user_block
                        WHERE user_block.blocker_user_id=:viewerUserId
                          AND user_block.blocked_user_id=r.user_id
                   )
                """;
        var query = jdbcClient.sql("""
                SELECT r.id, r.user_id, u.display_name, %s AS author_level, r.cid,
                       p.player_name_kor, p.background_image_url,
                       (SELECT pc.image_url
                          FROM card_classes cc JOIN player_classes pc ON pc.class_id=cc.class_id
                         WHERE cc.cid=p.cid AND pc.image_url IS NOT NULL
                         ORDER BY pc.display_order DESC, pc.class_name LIMIT 1) AS class_image_url,
                       p.overall_rating, p.primary_position,
                       r.rating, r.content, r.likes, r.dislikes, r.created_at
                  FROM reviews r
                  JOIN users u ON u.id = r.user_id
                  JOIN players p ON p.cid = r.cid
                 WHERE p.is_active = TRUE AND %s
                """.formatted(UserLevelSql.expression("u"), PUBLICLY_VISIBLE) + blockedFilter + """
                 ORDER BY r.created_at DESC, r.id DESC
                 LIMIT :limit
                """).param("limit", limit);
        if (viewerUserId != null) query = query.param("viewerUserId", viewerUserId);
        return query.query((rs, rowNum) -> new RecentReview(
                        rs.getLong("id"), rs.getLong("user_id"), rs.getString("display_name"), rs.getInt("author_level"),
                        rs.getLong("cid"), rs.getString("player_name_kor"), classCode(rs.getString("background_image_url")),
                        assetUrlResolver.resolve(rs.getString("class_image_url")),
                        rs.getInt("overall_rating"), rs.getString("primary_position"),
                        rs.getInt("rating"), rs.getString("content"),
                        rs.getInt("likes"), rs.getInt("dislikes"),
                        utcInstant(rs, "created_at")))
                .list();
    }

    public List<RecentReview> findByUser(long userId, int limit) {
        return jdbcClient.sql("""
                SELECT r.id, r.user_id, u.display_name, %s AS author_level, r.cid,
                       p.player_name_kor, p.background_image_url,
                       (SELECT pc.image_url
                          FROM card_classes cc JOIN player_classes pc ON pc.class_id=cc.class_id
                         WHERE cc.cid=p.cid AND pc.image_url IS NOT NULL
                         ORDER BY pc.display_order DESC, pc.class_name LIMIT 1) AS class_image_url,
                       p.overall_rating, p.primary_position,
                       r.rating, r.content, r.likes, r.dislikes, r.created_at
                  FROM reviews r
                  JOIN users u ON u.id = r.user_id
                  JOIN players p ON p.cid = r.cid
                 WHERE r.user_id=:userId AND %s
                 ORDER BY r.created_at DESC, r.id DESC
                 LIMIT :limit
                """.formatted(UserLevelSql.expression("u"), PUBLICLY_VISIBLE))
                .param("userId", userId)
                .param("limit", limit)
                .query((rs, rowNum) -> new RecentReview(
                        rs.getLong("id"), rs.getLong("user_id"), rs.getString("display_name"), rs.getInt("author_level"),
                        rs.getLong("cid"), rs.getString("player_name_kor"), classCode(rs.getString("background_image_url")),
                        assetUrlResolver.resolve(rs.getString("class_image_url")),
                        rs.getInt("overall_rating"), rs.getString("primary_position"),
                        rs.getInt("rating"), rs.getString("content"),
                        rs.getInt("likes"), rs.getInt("dislikes"),
                        utcInstant(rs, "created_at")))
                .list();
    }

    private String classCode(String backgroundImageUrl) {
        if (backgroundImageUrl == null || backgroundImageUrl.isBlank()) return "CLASS";
        String fileName = backgroundImageUrl.substring(backgroundImageUrl.lastIndexOf('/') + 1).toUpperCase();
        int classStart = fileName.indexOf("_B_");
        if (classStart < 0) return "CLASS";
        String code = fileName.substring(classStart + 3).replaceFirst("\\.(PNG|WEBP|JPG)$", "");
        code = code.replaceFirst("_(ICON.*|LIVE.*|STATIC.*)$", "");
        return code.isBlank() ? "CLASS" : code;
    }

    public Optional<Review> findById(long id) {
        return jdbcClient.sql(SELECT + " WHERE r.id = :id")
                .param("id", id).query(this::map).optional();
    }

    @Transactional
    public Review create(long userId, long cid, int rating, String content) {
        writeGuard.lockUser(userId);
        if (jdbcClient.sql("SELECT COUNT(*) > 0 FROM reviews WHERE user_id=:userId AND cid=:cid")
                .param("userId", userId).param("cid", cid).query(Boolean.class).single()) {
            throw new org.springframework.dao.DuplicateKeyException("One review per user and card");
        }
        if (!jdbcClient.sql("SELECT COUNT(*) > 0 FROM players WHERE cid=:cid")
                .param("cid", cid).query(Boolean.class).single()) {
            throw new org.springframework.web.server.ResponseStatusException(org.springframework.http.HttpStatus.NOT_FOUND,
                    "선수 카드를 찾을 수 없습니다.");
        }
        writeGuard.record(userId, CommunityWriteGuard.Action.REVIEW, content);
        jdbcClient.sql("""
                INSERT INTO reviews (user_id, cid, rating, content)
                VALUES (:userId, :cid, :rating, :content)
                """).param("userId", userId).param("cid", cid)
                .param("rating", rating).param("content", content).update();
        long id = jdbcClient.sql("SELECT LAST_INSERT_ID()").query(Long.class).single();
        return findById(id).orElseThrow();
    }

    @Transactional
    public Review update(long id, int rating, String content) {
        var author = findById(id).orElseThrow(() -> new org.springframework.web.server.ResponseStatusException(
                org.springframework.http.HttpStatus.NOT_FOUND, "평가를 찾을 수 없습니다."));
        writeGuard.lockUser(author.userId());
        String status = jdbcClient.sql("SELECT moderation_status FROM reviews WHERE id=:id FOR UPDATE")
                .param("id", id).query(String.class).optional().orElseThrow(() ->
                        new org.springframework.web.server.ResponseStatusException(org.springframework.http.HttpStatus.NOT_FOUND, "평가를 찾을 수 없습니다."));
        // A normal SELECT can retain the pre-lock REPEATABLE READ snapshot.
        var previous = jdbcClient.sql(SELECT + " WHERE r.id=:id FOR UPDATE")
                .param("id", id).query(this::map).single();
        if ("REMOVED".equals(status)) throw new org.springframework.web.server.ResponseStatusException(
                org.springframework.http.HttpStatus.FORBIDDEN, "운영정책에 따라 삭제된 후기는 수정할 수 없습니다.");
        if (previous.rating() == rating && previous.content().equals(content)) return previous;
        writeGuard.record(previous.userId(), CommunityWriteGuard.Action.REVIEW_EDIT, null);
        boolean changedContent = !previous.content().equals(content);
        jdbcClient.sql("UPDATE reviews SET rating=:rating, content=:content"
                        + (changedContent ? ", moderation_status='VISIBLE', hidden_until=NULL" : "") + " WHERE id=:id")
                .param("rating", rating).param("content", content).param("id", id).update();
        if (changedContent) jdbcClient.sql("DELETE FROM review_reports WHERE review_id=:id").param("id", id).update();
        return findById(id).orElseThrow();
    }

    public void delete(long id) {
        jdbcClient.sql("DELETE FROM reviews WHERE id=:id").param("id", id).update();
    }

    @Transactional
    public Review react(long id, long userId, String reaction) {
        writeGuard.requireInteraction(userId);
        jdbcClient.sql("SELECT r.id FROM reviews r WHERE r.id=:id AND " + PUBLICLY_VISIBLE
                        + " AND NOT EXISTS (SELECT 1 FROM community_user_blocks b WHERE b.blocker_user_id=:userId AND b.blocked_user_id=r.user_id) FOR UPDATE")
                .param("id", id).param("userId", userId).query(Long.class).optional().orElseThrow(() ->
                        new org.springframework.web.server.ResponseStatusException(org.springframework.http.HttpStatus.NOT_FOUND, "평가를 찾을 수 없습니다."));
        String previous = jdbcClient.sql("""
                SELECT reaction FROM review_reactions
                 WHERE review_id=:reviewId AND user_id=:userId
                """).param("reviewId", id).param("userId", userId)
                .query(String.class).optional().orElse(null);

        if (reaction.equals(previous)) {
            jdbcClient.sql("DELETE FROM review_reactions WHERE review_id=:reviewId AND user_id=:userId")
                    .param("reviewId", id).param("userId", userId).update();
            adjustCount(id, reaction, -1);
        } else if (previous == null) {
            jdbcClient.sql("""
                    INSERT INTO review_reactions (review_id, user_id, reaction)
                    VALUES (:reviewId, :userId, :reaction)
                    """).param("reviewId", id).param("userId", userId).param("reaction", reaction).update();
            adjustCount(id, reaction, 1);
        } else {
            jdbcClient.sql("""
                    UPDATE review_reactions SET reaction=:reaction
                     WHERE review_id=:reviewId AND user_id=:userId
                    """).param("reaction", reaction).param("reviewId", id).param("userId", userId).update();
            adjustCount(id, previous, -1);
            adjustCount(id, reaction, 1);
        }
        return findById(id).orElseThrow();
    }

    @Transactional
    public ReportStatus report(long reviewId, long reporterUserId, String reason) {
        return report(reviewId, reporterUserId, reason, null);
    }

    public ReportStatus report(long reviewId, long reporterUserId, String reason, String details) {
        var status = reportService.report(CommunityReportService.Target.REVIEW, reviewId, reporterUserId, reason, details);
        return new ReportStatus(status.reported(), status.reportCount(), status.hidden());
    }

    private void adjustCount(long id, String reaction, int delta) {
        String column = "like".equals(reaction) ? "likes" : "dislikes";
        jdbcClient.sql("UPDATE reviews SET " + column + " = GREATEST(" + column + " + :delta, 0) WHERE id=:id")
                .param("delta", delta).param("id", id).update();
    }

    private Review map(java.sql.ResultSet rs, int rowNum) throws java.sql.SQLException {
        return new Review(rs.getLong("id"), rs.getLong("user_id"), rs.getString("display_name"), rs.getInt("author_level"),
                rs.getLong("cid"), rs.getInt("rating"), rs.getString("content"),
                rs.getInt("likes"), rs.getInt("dislikes"),
                utcInstant(rs, "created_at"),
                utcInstant(rs, "updated_at"));
    }

    private Instant utcInstant(java.sql.ResultSet rs, String column) throws java.sql.SQLException {
        return rs.getObject(column, LocalDateTime.class).toInstant(ZoneOffset.UTC);
    }
}
