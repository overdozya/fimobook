package com.fimobook.backend.tool;

import java.time.LocalDateTime;
import java.util.List;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
public class CouponRepository {

    public record Coupon(long id, String title, String code, String description,
            LocalDateTime expiresAt, LocalDateTime createdAt) {
    }

    private final JdbcClient jdbcClient;

    public CouponRepository(JdbcClient jdbcClient) {
        this.jdbcClient = jdbcClient;
    }

    public List<Coupon> findActive(int limit) {
        return jdbcClient.sql("""
                SELECT id, title, code, description, expires_at, created_at
                  FROM coupons
                 WHERE is_active=TRUE
                   AND (expires_at IS NULL OR expires_at >= UTC_TIMESTAMP())
                 ORDER BY created_at DESC, id DESC
                 LIMIT :limit
                """).param("limit", limit).query((rs, rowNum) -> new Coupon(
                        rs.getLong("id"), rs.getString("title"), rs.getString("code"),
                        rs.getString("description"),
                        rs.getTimestamp("expires_at") == null ? null
                                : rs.getTimestamp("expires_at").toLocalDateTime(),
                        rs.getTimestamp("created_at").toLocalDateTime())).list();
    }

    public Coupon create(String title, String code, String description,
            LocalDateTime expiresAt, long createdBy) {
        jdbcClient.sql("""
                INSERT INTO coupons (title, code, description, expires_at, created_by)
                VALUES (:title, :code, :description, :expiresAt, :createdBy)
                """).param("title", title).param("code", code).param("description", description)
                .param("expiresAt", expiresAt).param("createdBy", createdBy).update();
        long id = jdbcClient.sql("SELECT LAST_INSERT_ID()").query(Long.class).single();
        return jdbcClient.sql("""
                SELECT id, title, code, description, expires_at, created_at
                  FROM coupons WHERE id=:id
                """).param("id", id).query((rs, rowNum) -> new Coupon(
                        rs.getLong("id"), rs.getString("title"), rs.getString("code"),
                        rs.getString("description"),
                        rs.getTimestamp("expires_at") == null ? null
                                : rs.getTimestamp("expires_at").toLocalDateTime(),
                        rs.getTimestamp("created_at").toLocalDateTime())).single();
    }

    public void deactivate(long id) {
        jdbcClient.sql("UPDATE coupons SET is_active=FALSE WHERE id=:id")
                .param("id", id).update();
    }
}
