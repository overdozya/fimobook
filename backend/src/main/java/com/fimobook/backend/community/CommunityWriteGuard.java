package com.fimobook.backend.community;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.text.Normalizer;
import java.time.Duration;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.HexFormat;
import java.util.Locale;

import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
public class CommunityWriteGuard {
    public enum Action {
        POST(60, 10, 900), COMMENT(10, 60, 60), REVIEW(30, 20, 300),
        REVIEW_EDIT(5, 60, 0), REPORT(0, 30, 0);

        final int intervalSeconds;
        final int hourlyLimit;
        final int duplicateSeconds;

        Action(int intervalSeconds, int hourlyLimit, int duplicateSeconds) {
            this.intervalSeconds = intervalSeconds;
            this.hourlyLimit = hourlyLimit;
            this.duplicateSeconds = duplicateSeconds;
        }
    }

    private final JdbcClient jdbc;

    public CommunityWriteGuard(JdbcClient jdbc) { this.jdbc = jdbc; }

    // The user lock and event belong to the content transaction. Failed writes
    // roll back their quota, and concurrent requests cannot both pass the check.
    @Transactional(propagation = Propagation.MANDATORY)
    public void lockUser(long userId) {
        jdbc.sql("SELECT id FROM users WHERE id=:userId FOR UPDATE")
                .param("userId", userId).query(Long.class).optional()
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "로그인이 필요합니다."));
    }

    @Transactional(propagation = Propagation.MANDATORY)
    public void requireInteraction(long userId) {
        lockUser(userId);
        boolean suspended = jdbc.sql("SELECT COALESCE(community_suspended_until > UTC_TIMESTAMP(), FALSE) FROM users WHERE id=:id")
                .param("id", userId).query(Boolean.class).single();
        if (suspended) throw new ResponseStatusException(HttpStatus.FORBIDDEN, "커뮤니티 이용이 일시 정지된 계정입니다.");
    }

    @Transactional(propagation = Propagation.MANDATORY)
    public void record(long userId, Action action, String content) {
        if (action == Action.REPORT) lockUser(userId);
        else requireInteraction(userId);
        LocalDateTime now = LocalDateTime.now(ZoneOffset.UTC);
        LocalDateTime cutoff = now.minusHours(1);
        var recent = jdbc.sql("""
                SELECT created_at FROM community_write_events
                 WHERE user_id=:userId AND action=:action AND created_at > :cutoff
                 ORDER BY created_at DESC
                """).param("userId", userId).param("action", action.name()).param("cutoff", cutoff)
                .query(LocalDateTime.class).list();
        if (!recent.isEmpty()) {
            long wait = secondsUntil(now, recent.get(0).plusSeconds(action.intervalSeconds));
            if (wait > 0) throw limited(wait);
        }
        if (recent.size() >= action.hourlyLimit) {
            throw limited(secondsUntil(now, recent.get(recent.size() - 1).plusHours(1)));
        }
        String hash = content == null ? null : contentHash(content);
        if (hash != null && action.duplicateSeconds > 0) {
            var duplicate = jdbc.sql("""
                    SELECT MAX(created_at) FROM community_write_events
                     WHERE user_id=:userId AND action=:action AND content_hash=:hash AND created_at > :cutoff
                    """).param("userId", userId).param("action", action.name()).param("hash", hash)
                    .param("cutoff", now.minusSeconds(action.duplicateSeconds))
                    .query(LocalDateTime.class).optional();
            if (duplicate.isPresent()) {
                long wait = secondsUntil(now, duplicate.get().plusSeconds(action.duplicateSeconds));
                throw new CommunityWriteLimitException("DUPLICATE_CONTENT",
                        "같은 내용을 반복해서 등록할 수 없습니다. " + wait + "초 후 다시 시도해주세요.", wait);
            }
        }
        jdbc.sql("""
                INSERT INTO community_write_events (user_id, action, content_hash, created_at)
                VALUES (:userId, :action, :hash, :now)
                """).param("userId", userId).param("action", action.name())
                .param("hash", hash, java.sql.Types.CHAR).param("now", now).update();
    }

    @Scheduled(initialDelay = 3_600_000, fixedDelay = 3_600_000)
    public void cleanup() {
        jdbc.sql("DELETE FROM community_write_events WHERE created_at < DATE_SUB(UTC_TIMESTAMP(), INTERVAL 1 DAY)").update();
    }

    static String contentHash(String content) {
        String normalized = Normalizer.normalize(content, Normalizer.Form.NFKC)
                .toLowerCase(Locale.ROOT).replaceAll("[\\p{Z}\\s\\p{Cf}]+", "");
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                    .digest(normalized.getBytes(StandardCharsets.UTF_8)));
        } catch (java.security.NoSuchAlgorithmException exception) {
            throw new IllegalStateException(exception);
        }
    }

    private long secondsUntil(LocalDateTime now, LocalDateTime end) {
        long milliseconds = Duration.between(now, end).toMillis();
        return milliseconds <= 0 ? 0 : (milliseconds + 999) / 1000;
    }

    private CommunityWriteLimitException limited(long seconds) {
        return new CommunityWriteLimitException("COMMUNITY_RATE_LIMITED",
                "등록이 너무 빠르거나 이용 횟수를 초과했습니다. " + Math.max(1, seconds) + "초 후 다시 시도해주세요.", seconds);
    }
}
