package com.fimobook.backend.player;

import java.util.List;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

@Repository
public class FavoritePlayerRepository {

    public static final int MAX_FAVORITES = 30;

    public enum ToggleStatus {
        ADDED,
        REMOVED,
        LIMIT_REACHED
    }

    public record ToggleResult(ToggleStatus status, int count) {
        public boolean favorite() {
            return status == ToggleStatus.ADDED;
        }
    }

    private final JdbcClient jdbcClient;

    public FavoritePlayerRepository(JdbcClient jdbcClient) {
        this.jdbcClient = jdbcClient;
    }

    public List<Long> findCids(long userId) {
        return jdbcClient.sql("""
                SELECT cid
                  FROM favorite_players
                 WHERE user_id=:userId
                 ORDER BY created_at DESC, cid DESC
                """)
                .param("userId", userId)
                .query(Long.class)
                .list();
    }

    public int count(long userId) {
        return jdbcClient.sql("SELECT COUNT(*) FROM favorite_players WHERE user_id=:userId")
                .param("userId", userId)
                .query(Integer.class)
                .single();
    }

    public boolean exists(long userId, long cid) {
        return jdbcClient.sql("SELECT COUNT(*) FROM favorite_players WHERE user_id=:userId AND cid=:cid")
                .param("userId", userId)
                .param("cid", cid)
                .query(Integer.class)
                .single() > 0;
    }

    @Transactional
    public ToggleResult toggle(long userId, long cid) {
        jdbcClient.sql("SELECT id FROM users WHERE id=:userId FOR UPDATE")
                .param("userId", userId)
                .query(Long.class)
                .single();

        if (exists(userId, cid)) {
            jdbcClient.sql("DELETE FROM favorite_players WHERE user_id=:userId AND cid=:cid")
                    .param("userId", userId)
                    .param("cid", cid)
                    .update();
            return new ToggleResult(ToggleStatus.REMOVED, count(userId));
        }

        int count = count(userId);
        if (count >= MAX_FAVORITES) {
            return new ToggleResult(ToggleStatus.LIMIT_REACHED, count);
        }

        jdbcClient.sql("INSERT INTO favorite_players (user_id, cid) VALUES (:userId, :cid)")
                .param("userId", userId)
                .param("cid", cid)
                .update();
        return new ToggleResult(ToggleStatus.ADDED, count + 1);
    }

    @Transactional
    public ToggleResult add(long userId, long cid) {
        jdbcClient.sql("SELECT id FROM users WHERE id=:userId FOR UPDATE")
                .param("userId", userId)
                .query(Long.class)
                .single();
        if (exists(userId, cid)) return new ToggleResult(ToggleStatus.ADDED, count(userId));
        int count = count(userId);
        if (count >= MAX_FAVORITES) return new ToggleResult(ToggleStatus.LIMIT_REACHED, count);
        jdbcClient.sql("INSERT INTO favorite_players (user_id, cid) VALUES (:userId, :cid)")
                .param("userId", userId)
                .param("cid", cid)
                .update();
        return new ToggleResult(ToggleStatus.ADDED, count + 1);
    }

    @Transactional
    public ToggleResult remove(long userId, long cid) {
        jdbcClient.sql("DELETE FROM favorite_players WHERE user_id=:userId AND cid=:cid")
                .param("userId", userId)
                .param("cid", cid)
                .update();
        return new ToggleResult(ToggleStatus.REMOVED, count(userId));
    }
}
