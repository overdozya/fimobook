package com.fimobook.backend.profile;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
public class ProfileRepository {

    public record Activity(long postCount, long commentCount, long reviewCount,
            long receivedPostLikes, long receivedReviewLikes, int minimumLevel) {

        public long receivedLikes() {
            return receivedPostLikes + receivedReviewLikes;
        }

        public long experience() {
            return postCount * 20 + commentCount * 5 + reviewCount * 15 + receivedLikes() * 2;
        }

        public int level() {
            return Math.max(minimumLevel, naturalLevel());
        }

        public int levelExperience() {
            return minimumLevel > naturalLevel() ? 0
                    : Math.toIntExact(experience() % UserLevelSql.EXPERIENCE_PER_LEVEL);
        }

        private int naturalLevel() {
            return Math.toIntExact(experience() / UserLevelSql.EXPERIENCE_PER_LEVEL + 1);
        }
    }

    private final JdbcClient jdbcClient;

    public ProfileRepository(JdbcClient jdbcClient) {
        this.jdbcClient = jdbcClient;
    }

    public Activity findActivity(long userId) {
        return jdbcClient.sql("""
                SELECT
                    u.level_floor,
                    (SELECT COUNT(*) FROM community_posts WHERE user_id=:userId) AS post_count,
                    (SELECT COUNT(*) FROM community_comments WHERE user_id=:userId) AS comment_count,
                    (SELECT COUNT(*) FROM reviews WHERE user_id=:userId) AS review_count,
                    (SELECT COALESCE(SUM(likes), 0) FROM community_posts WHERE user_id=:userId) AS received_post_likes,
                    (SELECT COALESCE(SUM(likes), 0) FROM reviews WHERE user_id=:userId) AS received_review_likes
                  FROM users u
                 WHERE u.id=:userId
                """).param("userId", userId).query((rs, rowNum) -> new Activity(
                        rs.getLong("post_count"), rs.getLong("comment_count"), rs.getLong("review_count"),
                        rs.getLong("received_post_likes"), rs.getLong("received_review_likes"),
                rs.getInt("level_floor"))).single();
    }

}
