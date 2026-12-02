package com.fimobook.backend.community;

import com.fimobook.backend.profile.UserLevelSql;
import com.fimobook.backend.squad.SquadController;

import java.time.LocalDateTime;
import java.util.Collections;
import java.util.List;
import java.util.Optional;
import java.sql.Types;

import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import tools.jackson.core.JacksonException;
import tools.jackson.databind.json.JsonMapper;

@Repository
public class CommunityRepository {

    public record PostSummary(long id, String category, String title, String authorName, int authorLevel,
            int viewCount, int likes, int commentCount, boolean hasSquad, boolean hasPoll, LocalDateTime createdAt) {
    }

    public record PostDetail(long id, long userId, String category, String title, String content,
            String authorName, int authorLevel, String formationId, int viewCount, int likes, int commentCount,
            boolean hasSquad, boolean hasPoll, LocalDateTime createdAt, LocalDateTime updatedAt) {
    }

    public record Comment(long id, long userId, String authorName, int authorLevel, String content,
            LocalDateTime createdAt, LocalDateTime updatedAt) {
    }

    public record PollOption(long id, int optionOrder, String label, Long cid, int votes) {
    }

    public record Poll(long postId, int totalVotes, Long selectedOptionId, List<PollOption> options) {
    }

    public record FeaturedPoll(long postId, String category, String title, int likes, int totalVotes, LocalDateTime createdAt) {
    }

    public record BookmarkStatus(boolean bookmarked) {
    }

    public record ReportStatus(boolean reported, int reportCount, boolean hidden) {
    }

    public record BlockStatus(boolean blocked) {
    }

    public record BlockedUser(long userId, String displayName, int level, LocalDateTime blockedAt) {
    }

    private final JdbcClient jdbcClient;
    private final JsonMapper jsonMapper;
    private final CommunityWriteGuard writeGuard;
    private final CommunityReportService reportService;

    public CommunityRepository(JdbcClient jdbcClient, JsonMapper jsonMapper,
            CommunityWriteGuard writeGuard, CommunityReportService reportService) {
        this.jdbcClient = jdbcClient;
        this.jsonMapper = jsonMapper;
        this.writeGuard = writeGuard;
        this.reportService = reportService;
    }

    public List<PostSummary> findPosts(String category, String sort, int limit, int offset, Long viewerUserId) {
        return findPosts(category, sort, limit, offset, viewerUserId, null);
    }

    public List<PostSummary> findPosts(String category, String sort, int limit, int offset, Long viewerUserId,
            String keyword) {
        StringBuilder where = new StringBuilder(" WHERE (p.moderation_status='VISIBLE' OR (p.moderation_status='TEMP_HIDDEN' AND p.hidden_until <= UTC_TIMESTAMP()))");
        if (category != null) where.append(" AND p.category=:category");
        if (keyword != null) where.append(" AND (p.title LIKE :keyword OR p.content LIKE :keyword)");
        if (viewerUserId != null) where.append("""
                 AND NOT EXISTS(
                     SELECT 1 FROM community_user_blocks block
                      WHERE block.blocker_user_id=:viewerUserId AND block.blocked_user_id=p.user_id
                 )
                """);
        if ("daily".equals(sort)) where.append(" AND p.created_at >= DATE_SUB(NOW(), INTERVAL 1 DAY)");
        if ("weekly".equals(sort)) where.append(" AND p.created_at >= DATE_SUB(NOW(), INTERVAL 7 DAY)");
        String order = "latest".equals(sort)
                ? "p.created_at DESC, p.id DESC"
                : "(p.likes * 4 + COUNT(c.id) * 2 + LEAST(p.view_count, 100)) DESC, p.created_at DESC";
        var query = jdbcClient.sql("""
                SELECT p.id, p.category, p.title, u.display_name, %s AS author_level, p.view_count, p.likes,
                       COUNT(c.id) AS comment_count,
                       EXISTS(SELECT 1 FROM community_post_squad_players s WHERE s.post_id=p.id) AS has_squad,
                       EXISTS(SELECT 1 FROM community_polls poll WHERE poll.post_id=p.id) AS has_poll,
                       p.created_at
                  FROM community_posts p
                  JOIN users u ON u.id=p.user_id
                  LEFT JOIN community_comments c ON c.post_id=p.id
                """.formatted(UserLevelSql.expression("u")) + where
                + " GROUP BY p.id, p.category, p.title, u.id, u.display_name, u.level_floor, p.view_count, p.likes, p.created_at ORDER BY "
                + order + " LIMIT :limit OFFSET :offset")
                .param("limit", limit).param("offset", offset);
        if (category != null) query = query.param("category", category);
        if (keyword != null) query = query.param("keyword", "%" + keyword + "%");
        if (viewerUserId != null) query = query.param("viewerUserId", viewerUserId);
        return query.query((rs, rowNum) -> new PostSummary(
                rs.getLong("id"), rs.getString("category"), rs.getString("title"),
                rs.getString("display_name"), rs.getInt("author_level"), rs.getInt("view_count"), rs.getInt("likes"),
                rs.getInt("comment_count"), rs.getBoolean("has_squad"), rs.getBoolean("has_poll"),
                rs.getTimestamp("created_at").toLocalDateTime())).list();
    }

    public List<PostSummary> findPostsByUser(long userId, int limit) {
        return jdbcClient.sql("""
                SELECT p.id, p.category, p.title, u.display_name, %s AS author_level, p.view_count, p.likes,
                       COUNT(c.id) AS comment_count,
                       EXISTS(SELECT 1 FROM community_post_squad_players s WHERE s.post_id=p.id) AS has_squad,
                       EXISTS(SELECT 1 FROM community_polls poll WHERE poll.post_id=p.id) AS has_poll,
                       p.created_at
                  FROM community_posts p
                  JOIN users u ON u.id=p.user_id
                  LEFT JOIN community_comments c ON c.post_id=p.id
                 WHERE p.user_id=:userId
                   AND (p.moderation_status='VISIBLE' OR (p.moderation_status='TEMP_HIDDEN' AND p.hidden_until <= UTC_TIMESTAMP()))
                 GROUP BY p.id, p.category, p.title, u.id, u.display_name, u.level_floor, p.view_count, p.likes, p.created_at
                 ORDER BY p.created_at DESC, p.id DESC
                 LIMIT :limit
                """.formatted(UserLevelSql.expression("u"))).param("userId", userId).param("limit", limit)
                .query((rs, rowNum) -> new PostSummary(
                        rs.getLong("id"), rs.getString("category"), rs.getString("title"),
                        rs.getString("display_name"), rs.getInt("author_level"), rs.getInt("view_count"), rs.getInt("likes"),
                        rs.getInt("comment_count"), rs.getBoolean("has_squad"), rs.getBoolean("has_poll"),
                rs.getTimestamp("created_at").toLocalDateTime())).list();
    }

    public List<PostSummary> findBookmarkedPosts(long userId, int limit) {
        return jdbcClient.sql("""
                SELECT p.id, p.category, p.title, u.display_name, %s AS author_level, p.view_count, p.likes,
                       COUNT(c.id) AS comment_count,
                       EXISTS(SELECT 1 FROM community_post_squad_players s WHERE s.post_id=p.id) AS has_squad,
                       EXISTS(SELECT 1 FROM community_polls poll WHERE poll.post_id=p.id) AS has_poll,
                       p.created_at
                  FROM community_post_bookmarks b
                  JOIN community_posts p ON p.id=b.post_id
                  JOIN users u ON u.id=p.user_id
                  LEFT JOIN community_comments c ON c.post_id=p.id
                 WHERE b.user_id=:userId
                   AND (p.moderation_status='VISIBLE' OR (p.moderation_status='TEMP_HIDDEN' AND p.hidden_until <= UTC_TIMESTAMP()))
                 GROUP BY p.id, p.category, p.title, u.id, u.display_name, u.level_floor,
                          p.view_count, p.likes, p.created_at, b.created_at
                 ORDER BY b.created_at DESC
                 LIMIT :limit
                """.formatted(UserLevelSql.expression("u"))).param("userId", userId).param("limit", limit)
                .query((rs, rowNum) -> new PostSummary(
                        rs.getLong("id"), rs.getString("category"), rs.getString("title"),
                        rs.getString("display_name"), rs.getInt("author_level"), rs.getInt("view_count"), rs.getInt("likes"),
                        rs.getInt("comment_count"), rs.getBoolean("has_squad"), rs.getBoolean("has_poll"),
                        rs.getTimestamp("created_at").toLocalDateTime())).list();
    }

    public Optional<PostDetail> findById(long id) {
        return jdbcClient.sql("""
                SELECT p.id, p.user_id, p.category, p.title, p.content, u.display_name, %s AS author_level,
                       p.formation_id, p.view_count, p.likes, COUNT(c.id) AS comment_count,
                       EXISTS(SELECT 1 FROM community_post_squad_players s WHERE s.post_id=p.id) AS has_squad,
                       EXISTS(SELECT 1 FROM community_polls poll WHERE poll.post_id=p.id) AS has_poll,
                       p.created_at, p.updated_at
                  FROM community_posts p
                  JOIN users u ON u.id=p.user_id
                  LEFT JOIN community_comments c ON c.post_id=p.id
                 WHERE p.id=:id
                 GROUP BY p.id, p.user_id, p.category, p.title, p.content, u.id, u.display_name, u.level_floor,
                          p.formation_id, p.view_count, p.likes, p.created_at, p.updated_at
                """.formatted(UserLevelSql.expression("u"))).param("id", id).query((rs, rowNum) -> new PostDetail(
                        rs.getLong("id"), rs.getLong("user_id"), rs.getString("category"),
                        rs.getString("title"), rs.getString("content"), rs.getString("display_name"),
                        rs.getInt("author_level"), rs.getString("formation_id"), rs.getInt("view_count"), rs.getInt("likes"),
                        rs.getInt("comment_count"), rs.getBoolean("has_squad"), rs.getBoolean("has_poll"),
                        rs.getTimestamp("created_at").toLocalDateTime(),
                        rs.getTimestamp("updated_at").toLocalDateTime())).optional();
    }

    public List<Comment> findComments(long postId, Long viewerUserId) {
        String blockedFilter = viewerUserId == null ? "" : """
                 AND NOT EXISTS(
                     SELECT 1 FROM community_user_blocks block
                      WHERE block.blocker_user_id=:viewerUserId AND block.blocked_user_id=c.user_id
                 )
                """;
        var query = jdbcClient.sql("""
                SELECT c.id, c.user_id, u.display_name, %s AS author_level, c.content, c.created_at, c.updated_at
                 FROM community_comments c JOIN users u ON u.id=c.user_id
                 WHERE c.post_id=:postId
                   AND (c.moderation_status='VISIBLE'
                        OR (c.moderation_status='TEMP_HIDDEN' AND c.hidden_until <= UTC_TIMESTAMP()))
                """.formatted(UserLevelSql.expression("u")) + blockedFilter + " ORDER BY c.created_at, c.id")
                .param("postId", postId);
        if (viewerUserId != null) query = query.param("viewerUserId", viewerUserId);
        return query.query((rs, rowNum) -> new Comment(
                        rs.getLong("id"), rs.getLong("user_id"), rs.getString("display_name"),
                        rs.getInt("author_level"), rs.getString("content"), rs.getTimestamp("created_at").toLocalDateTime(),
                        rs.getTimestamp("updated_at").toLocalDateTime())).list();
    }

    @Transactional
    public long createPost(long userId, String category, String title, String content,
            String formationId, List<SquadController.SquadSlotRequest> squad,
            List<CommunityController.PollOptionRequest> pollOptions) {
        validateSquadPlayers(squad);
        writeGuard.record(userId, CommunityWriteGuard.Action.POST, title + "\n" + content);
        jdbcClient.sql("""
                INSERT INTO community_posts (user_id, category, title, content, formation_id)
                VALUES (:userId, :category, :title, :content, :formationId)
                """).param("userId", userId).param("category", category).param("title", title)
                .param("content", content).param("formationId", squad.isEmpty() ? null : formationId).update();
        long postId = jdbcClient.sql("SELECT LAST_INSERT_ID()").query(Long.class).single();
        for (var slot : squad) {
            jdbcClient.sql("""
                    INSERT INTO community_post_squad_players
                           (post_id, slot_id, cid, evolution_level, training_level, skill_levels, configured_play_styles)
                    VALUES (:postId, :slotId, :cid, :evolutionLevel, :trainingLevel, :skillLevels, :playStyles)
                    """).param("postId", postId).param("slotId", slot.slotId()).param("cid", slot.cid())
                    .param("evolutionLevel", slot.normalizedEvolutionLevel())
                    .param("trainingLevel", slot.normalizedTrainingLevel())
                    .param("skillLevels", writeJson(slot.normalizedSkillLevels()))
                    .param("playStyles", writeJson(slot.normalizedPlayStyles())).update();
        }
        if (!pollOptions.isEmpty()) {
            jdbcClient.sql("INSERT INTO community_polls (post_id) VALUES (:postId)")
                    .param("postId", postId).update();
            for (int index = 0; index < pollOptions.size(); index++) {
                var option = pollOptions.get(index);
                jdbcClient.sql("""
                        INSERT INTO community_poll_options (post_id, option_order, label, cid)
                        VALUES (:postId, :optionOrder, :label, :cid)
                        """).param("postId", postId).param("optionOrder", index)
                        .param("label", option.label().trim()).param("cid", option.cid(), Types.BIGINT).update();
            }
        }
        return postId;
    }

    public Optional<Poll> findPoll(long postId, Long userId) {
        List<PollOption> options = jdbcClient.sql("""
                SELECT id, option_order, label, cid, votes
                  FROM community_poll_options
                 WHERE post_id=:postId
                 ORDER BY option_order
                """).param("postId", postId).query((rs, rowNum) -> new PollOption(
                        rs.getLong("id"), rs.getInt("option_order"), rs.getString("label"),
                        rs.getObject("cid", Long.class), rs.getInt("votes"))).list();
        if (options.isEmpty()) return Optional.empty();
        Long selectedOptionId = userId == null ? null : jdbcClient.sql("""
                SELECT option_id FROM community_poll_votes WHERE post_id=:postId AND user_id=:userId
                """).param("postId", postId).param("userId", userId).query(Long.class).optional().orElse(null);
        int totalVotes = options.stream().mapToInt(PollOption::votes).sum();
        return Optional.of(new Poll(postId, totalVotes, selectedOptionId, options));
    }

    public List<FeaturedPoll> findLatestPolls(int limit, Long viewerUserId) {
        String blockedFilter = viewerUserId == null ? "" : """
                 AND NOT EXISTS(
                     SELECT 1 FROM community_user_blocks block
                      WHERE block.blocker_user_id=:viewerUserId AND block.blocked_user_id=p.user_id
                 )
                """;
        var query = jdbcClient.sql("""
                SELECT p.id, p.category, p.title, p.likes, p.created_at, COALESCE(SUM(o.votes), 0) AS total_votes
                  FROM community_posts p
                  JOIN users author ON author.id=p.user_id
                  JOIN community_polls poll ON poll.post_id=p.id
                  JOIN community_poll_options o ON o.post_id=p.id
                 WHERE (p.moderation_status='VISIBLE'
                        OR (p.moderation_status='TEMP_HIDDEN' AND p.hidden_until <= UTC_TIMESTAMP()))
                """ + blockedFilter + """
                 GROUP BY p.id, p.category, p.title, p.likes, p.created_at, author.email
                 ORDER BY p.created_at DESC, p.id DESC
                 LIMIT :limit
                """).param("limit", limit);
        if (viewerUserId != null) query = query.param("viewerUserId", viewerUserId);
        return query.query((rs, rowNum) -> new FeaturedPoll(
                        rs.getLong("id"), rs.getString("category"), rs.getString("title"), rs.getInt("likes"),
                        rs.getInt("total_votes"), rs.getTimestamp("created_at").toLocalDateTime())).list();
    }

    @Transactional
    public Poll vote(long postId, long optionId, long userId) {
        writeGuard.requireInteraction(userId);
        lockPublicPost(postId);
        PollOption target = jdbcClient.sql("""
                SELECT id, option_order, label, cid, votes
                  FROM community_poll_options WHERE post_id=:postId AND id=:optionId
                """).param("postId", postId).param("optionId", optionId)
                .query((rs, rowNum) -> new PollOption(rs.getLong("id"), rs.getInt("option_order"),
                        rs.getString("label"), rs.getObject("cid", Long.class), rs.getInt("votes")))
                .optional().orElseThrow(() -> new ResponseStatusException(HttpStatus.BAD_REQUEST, "투표 선택지가 올바르지 않습니다."));
        Long previous = jdbcClient.sql("SELECT option_id FROM community_poll_votes WHERE post_id=:postId AND user_id=:userId")
                .param("postId", postId).param("userId", userId).query(Long.class).optional().orElse(null);
        if (previous != null && previous == target.id()) return findPoll(postId, userId).orElseThrow();
        if (previous != null) {
            jdbcClient.sql("UPDATE community_poll_options SET votes=GREATEST(votes-1,0) WHERE id=:id")
                    .param("id", previous).update();
            jdbcClient.sql("UPDATE community_poll_votes SET option_id=:optionId WHERE post_id=:postId AND user_id=:userId")
                    .param("optionId", optionId).param("postId", postId).param("userId", userId).update();
        } else {
            jdbcClient.sql("INSERT INTO community_poll_votes (post_id,user_id,option_id) VALUES (:postId,:userId,:optionId)")
                    .param("postId", postId).param("userId", userId).param("optionId", optionId).update();
        }
        jdbcClient.sql("UPDATE community_poll_options SET votes=votes+1 WHERE id=:id").param("id", optionId).update();
        return findPoll(postId, userId).orElseThrow();
    }

    public void incrementViews(long id) {
        jdbcClient.sql("UPDATE community_posts SET view_count=view_count+1 WHERE id=:id")
                .param("id", id).update();
    }

    public BookmarkStatus bookmarkStatus(long postId, Long userId) {
        if (userId == null) return new BookmarkStatus(false);
        boolean bookmarked = jdbcClient.sql("""
                SELECT EXISTS(
                    SELECT 1 FROM community_post_bookmarks
                     WHERE post_id=:postId AND user_id=:userId
                )
                """).param("postId", postId).param("userId", userId).query(Boolean.class).single();
        return new BookmarkStatus(bookmarked);
    }

    @Transactional
    public BookmarkStatus toggleBookmark(long postId, long userId) {
        boolean bookmarked = bookmarkStatus(postId, userId).bookmarked();
        if (bookmarked) {
            jdbcClient.sql("DELETE FROM community_post_bookmarks WHERE post_id=:postId AND user_id=:userId")
                    .param("postId", postId).param("userId", userId).update();
            return new BookmarkStatus(false);
        }
        jdbcClient.sql("""
                INSERT INTO community_post_bookmarks (post_id, user_id)
                VALUES (:postId, :userId)
                """).param("postId", postId).param("userId", userId).update();
        return new BookmarkStatus(true);
    }

    @Transactional
    public ReportStatus reportPost(long postId, long reporterUserId, String reason) {
        return reportPost(postId, reporterUserId, reason, null);
    }

    public ReportStatus reportPost(long postId, long reporterUserId, String reason, String details) {
        var status = reportService.report(CommunityReportService.Target.POST, postId, reporterUserId, reason, details);
        return new ReportStatus(status.reported(), status.reportCount(), status.hidden());
    }

    public ReportStatus reportUser(long reportedUserId, long reporterUserId, String reason) {
        return reportUser(reportedUserId, reporterUserId, reason, null);
    }

    public ReportStatus reportUser(long reportedUserId, long reporterUserId, String reason, String details) {
        var status = reportService.report(CommunityReportService.Target.USER, reportedUserId, reporterUserId, reason, details);
        return new ReportStatus(status.reported(), status.reportCount(), status.hidden());
    }

    public BlockStatus blockUser(long blockerUserId, long blockedUserId) {
        jdbcClient.sql("""
                INSERT IGNORE INTO community_user_blocks (blocker_user_id, blocked_user_id)
                VALUES (:blockerUserId, :blockedUserId)
                """).param("blockerUserId", blockerUserId).param("blockedUserId", blockedUserId).update();
        return new BlockStatus(true);
    }

    public List<BlockedUser> findBlockedUsers(long blockerUserId) {
        return jdbcClient.sql("""
                SELECT blocked.id AS user_id, blocked.display_name,
                       %s AS user_level, user_block.created_at
                  FROM community_user_blocks user_block
                  JOIN users blocked ON blocked.id=user_block.blocked_user_id
                 WHERE user_block.blocker_user_id=:blockerUserId
                 ORDER BY user_block.created_at DESC, blocked.id DESC
                """.formatted(UserLevelSql.expression("blocked")))
                .param("blockerUserId", blockerUserId)
                .query((rs, rowNum) -> new BlockedUser(
                        rs.getLong("user_id"), rs.getString("display_name"), rs.getInt("user_level"),
                        rs.getTimestamp("created_at").toLocalDateTime()))
                .list();
    }

    public BlockStatus unblockUser(long blockerUserId, long blockedUserId) {
        jdbcClient.sql("""
                DELETE FROM community_user_blocks
                 WHERE blocker_user_id=:blockerUserId AND blocked_user_id=:blockedUserId
                """).param("blockerUserId", blockerUserId).param("blockedUserId", blockedUserId).update();
        return new BlockStatus(false);
    }

    public boolean isBlocked(long blockerUserId, long blockedUserId) {
        return jdbcClient.sql("""
                SELECT EXISTS(
                    SELECT 1 FROM community_user_blocks
                     WHERE blocker_user_id=:blockerUserId AND blocked_user_id=:blockedUserId
                )
                """).param("blockerUserId", blockerUserId).param("blockedUserId", blockedUserId)
                .query(Boolean.class).single();
    }

    @Transactional
    public PostDetail toggleLike(long id, long userId) {
        writeGuard.requireInteraction(userId);
        lockPublicPost(id);
        boolean exists = jdbcClient.sql("SELECT COUNT(*) FROM community_post_reactions WHERE post_id=:id AND user_id=:userId")
                .param("id", id).param("userId", userId).query(Integer.class).single() > 0;
        if (exists) {
            jdbcClient.sql("DELETE FROM community_post_reactions WHERE post_id=:id AND user_id=:userId")
                    .param("id", id).param("userId", userId).update();
            jdbcClient.sql("UPDATE community_posts SET likes=GREATEST(likes-1,0) WHERE id=:id").param("id", id).update();
        } else {
            jdbcClient.sql("INSERT INTO community_post_reactions (post_id,user_id) VALUES (:id,:userId)")
                    .param("id", id).param("userId", userId).update();
            jdbcClient.sql("UPDATE community_posts SET likes=likes+1 WHERE id=:id").param("id", id).update();
        }
        return findById(id).orElseThrow();
    }

    @Transactional
    public Comment createComment(long postId, long userId, String content) {
        writeGuard.record(userId, CommunityWriteGuard.Action.COMMENT, content);
        lockPublicPost(postId);
        jdbcClient.sql("INSERT INTO community_comments (post_id,user_id,content) VALUES (:postId,:userId,:content)")
                .param("postId", postId).param("userId", userId).param("content", content).update();
        long id = jdbcClient.sql("SELECT LAST_INSERT_ID()").query(Long.class).single();
        return jdbcClient.sql("""
                SELECT c.id,c.user_id,u.display_name,%s AS author_level,c.content,c.created_at,c.updated_at
                  FROM community_comments c JOIN users u ON u.id=c.user_id WHERE c.id=:id
                """.formatted(UserLevelSql.expression("u"))).param("id", id).query((rs, rowNum) -> new Comment(
                        rs.getLong("id"), rs.getLong("user_id"), rs.getString("display_name"),
                        rs.getInt("author_level"), rs.getString("content"), rs.getTimestamp("created_at").toLocalDateTime(),
                        rs.getTimestamp("updated_at").toLocalDateTime())).single();
    }

    private void lockPublicPost(long id) {
        jdbcClient.sql("SELECT id FROM community_posts WHERE id=:id AND (moderation_status='VISIBLE'"
                        + " OR (moderation_status='TEMP_HIDDEN' AND hidden_until<=UTC_TIMESTAMP())) FOR UPDATE")
                .param("id", id).query(Long.class).optional().orElseThrow(() ->
                        new ResponseStatusException(HttpStatus.NOT_FOUND, "게시글을 찾을 수 없습니다."));
    }

    public void deleteComment(long id) {
        jdbcClient.sql("DELETE FROM community_comments WHERE id=:id").param("id", id).update();
    }

    public Optional<Long> findCommentUserId(long commentId) {
        return jdbcClient.sql("SELECT user_id FROM community_comments WHERE id=:id")
                .param("id", commentId).query(Long.class).optional();
    }

    @Transactional
    public ReportStatus reportComment(long commentId, long reporterUserId, String reason) {
        return reportComment(commentId, reporterUserId, reason, null);
    }

    public ReportStatus reportComment(long commentId, long reporterUserId, String reason, String details) {
        var status = reportService.report(CommunityReportService.Target.COMMENT, commentId, reporterUserId, reason, details);
        return new ReportStatus(status.reported(), status.reportCount(), status.hidden());
    }

    public boolean isPostPubliclyVisible(long postId) {
        return jdbcClient.sql("""
                SELECT EXISTS(
                    SELECT 1 FROM community_posts
                     WHERE id=:postId
                       AND (moderation_status='VISIBLE'
                            OR (moderation_status='TEMP_HIDDEN' AND hidden_until <= UTC_TIMESTAMP()))
                )
                """).param("postId", postId).query(Boolean.class).single();
    }

    public void delete(long id) {
        jdbcClient.sql("DELETE FROM community_posts WHERE id=:id").param("id", id).update();
    }

    private void validateSquadPlayers(List<SquadController.SquadSlotRequest> squad) {
        if (squad.isEmpty()) return;
        List<Long> cids = squad.stream().map(SquadController.SquadSlotRequest::cid).toList();
        String placeholders = String.join(",", Collections.nCopies(cids.size(), "?"));
        List<Long> pids = jdbcClient.sql("SELECT pid FROM players WHERE cid IN (" + placeholders + ")")
                .params(cids).query(Long.class).list();
        if (pids.size() != cids.size() || pids.stream().distinct().count() != pids.size()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "공유 스쿼드에 존재하지 않거나 중복된 선수가 있습니다.");
        }
    }

    private String writeJson(Object value) {
        try {
            return jsonMapper.writeValueAsString(value);
        } catch (JacksonException error) {
            throw new IllegalArgumentException("스쿼드 설정을 저장할 수 없습니다.", error);
        }
    }
}
