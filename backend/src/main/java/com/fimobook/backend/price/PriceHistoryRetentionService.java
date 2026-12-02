package com.fimobook.backend.price;

import java.time.LocalDateTime;
import java.time.ZoneOffset;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

@Component
public class PriceHistoryRetentionService {

    private static final Logger LOGGER = LoggerFactory.getLogger(PriceHistoryRetentionService.class);
    private static final int DELETE_BATCH_SIZE = 10_000;

    private final JdbcClient jdbcClient;
    private final int retentionDays;

    public PriceHistoryRetentionService(
            JdbcClient jdbcClient,
            @Value("${fimo.price-history.retention-days:15}") int retentionDays) {
        this.jdbcClient = jdbcClient;
        this.retentionDays = Math.max(1, retentionDays);
    }

    @Scheduled(cron = "${fimo.price-history.cleanup-cron:0 10 4 * * *}", zone = "Asia/Seoul")
    public void deleteExpiredHistory() {
        LocalDateTime cutoff = LocalDateTime.now(ZoneOffset.UTC).minusDays(retentionDays);
        int totalDeleted = 0;
        int deleted;
        do {
            deleted = jdbcClient.sql("""
                    DELETE FROM card_price_history
                     WHERE observed_at < :cutoff
                     ORDER BY observed_at ASC
                     LIMIT :batchSize
                    """)
                    .param("cutoff", cutoff)
                    .param("batchSize", DELETE_BATCH_SIZE)
                    .update();
            totalDeleted += deleted;
        } while (deleted == DELETE_BATCH_SIZE);

        if (totalDeleted > 0) {
            LOGGER.info("Deleted {} price-history rows older than {} days", totalDeleted, retentionDays);
        }
    }
}
