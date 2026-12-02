package com.fimobook.backend.player;

import java.time.LocalDateTime;
import java.time.ZoneOffset;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

@Component
public class PlayerEngagementRetentionService {

    private static final Logger LOGGER = LoggerFactory.getLogger(PlayerEngagementRetentionService.class);

    private final PlayerEngagementRepository repository;
    private final int retentionDays;

    public PlayerEngagementRetentionService(
            PlayerEngagementRepository repository,
            @Value("${fimo.player-engagement.retention-days:30}") int retentionDays) {
        this.repository = repository;
        this.retentionDays = Math.max(7, retentionDays);
    }

    @Scheduled(cron = "${fimo.player-engagement.cleanup-cron:0 20 4 * * *}", zone = "Asia/Seoul")
    public void deleteExpiredBuckets() {
        LocalDateTime cutoff = LocalDateTime.now(ZoneOffset.UTC).minusDays(retentionDays);
        int deleted = repository.deleteBefore(cutoff);
        if (deleted > 0) {
            LOGGER.info("Deleted {} player-engagement buckets older than {} days", deleted, retentionDays);
        }
    }
}
