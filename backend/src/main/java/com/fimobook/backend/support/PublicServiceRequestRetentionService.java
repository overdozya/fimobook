package com.fimobook.backend.support;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

@Service
public class PublicServiceRequestRetentionService {

    private final JdbcClient jdbcClient;

    public PublicServiceRequestRetentionService(JdbcClient jdbcClient) {
        this.jdbcClient = jdbcClient;
    }

    @Scheduled(cron = "${fimo.public-requests.cleanup-cron:0 40 4 * * *}", zone = "Asia/Seoul")
    public void deleteResolvedRequestsPastRetention() {
        jdbcClient.sql("""
                DELETE FROM public_service_requests
                 WHERE status IN ('COMPLETED', 'REJECTED')
                   AND resolved_at < DATE_SUB(NOW(), INTERVAL 30 DAY)
                """).update();
    }
}
