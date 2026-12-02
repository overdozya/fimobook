package com.fimobook.backend.auth;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

@Service
public class RefreshTokenRetentionService {
    private final JdbcClient jdbc;

    public RefreshTokenRetentionService(JdbcClient jdbc) { this.jdbc = jdbc; }

    // Retain revoked tokens until their original expiry; never remove an active session.
    @Scheduled(cron = "${fimo.auth.refresh-cleanup-cron:0 50 4 * * *}", zone = "Asia/Seoul")
    public int deleteExpiredTokens() {
        return jdbc.sql("DELETE FROM auth_refresh_tokens WHERE expires_at <= :now")
                .param("now", java.time.LocalDateTime.now()).update();
    }
}
