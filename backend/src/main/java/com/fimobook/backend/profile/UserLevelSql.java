package com.fimobook.backend.profile;

public final class UserLevelSql {

    public static final int EXPERIENCE_PER_LEVEL = 50;

    private UserLevelSql() {
    }

    public static String expression(String userAlias) {
        return """
                GREATEST(COALESCE(%1$s.level_floor, 1), FLOOR((
                    (SELECT COUNT(*) FROM community_posts level_posts WHERE level_posts.user_id=%1$s.id) * 20
                  + (SELECT COUNT(*) FROM community_comments level_comments WHERE level_comments.user_id=%1$s.id) * 5
                  + (SELECT COUNT(*) FROM reviews level_reviews WHERE level_reviews.user_id=%1$s.id) * 15
                  + (SELECT COALESCE(SUM(level_posts_likes.likes), 0) FROM community_posts level_posts_likes WHERE level_posts_likes.user_id=%1$s.id) * 2
                  + (SELECT COALESCE(SUM(level_review_likes.likes), 0) FROM reviews level_review_likes WHERE level_review_likes.user_id=%1$s.id) * 2
                ) / %2$d) + 1)
                """.formatted(userAlias, EXPERIENCE_PER_LEVEL).trim();
    }
}
