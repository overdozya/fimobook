package com.fimobook.backend.player;

import java.time.LocalDateTime;
import java.time.ZoneOffset;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
public class PlayerEngagementRepository {

    private final JdbcClient jdbcClient;

    public PlayerEngagementRepository(JdbcClient jdbcClient) {
        this.jdbcClient = jdbcClient;
    }

    public void recordSearchClick(long cid) {
        record(cid, 1, 0);
    }

    public void recordDetailView(long cid) {
        record(cid, 0, 1);
    }

    public int deleteBefore(LocalDateTime cutoff) {
        return jdbcClient.sql("DELETE FROM player_engagement_hourly WHERE bucket_start < :cutoff")
                .param("cutoff", cutoff)
                .update();
    }

    private void record(long cid, int searchClicks, int detailViews) {
        LocalDateTime bucketStart = LocalDateTime.now(ZoneOffset.UTC).withMinute(0).withSecond(0).withNano(0);
        jdbcClient.sql("""
                INSERT INTO player_engagement_hourly
                       (cid, bucket_start, search_clicks, detail_views)
                VALUES (:cid, :bucketStart, :searchClicks, :detailViews)
                ON DUPLICATE KEY UPDATE
                       search_clicks = search_clicks + VALUES(search_clicks),
                       detail_views = detail_views + VALUES(detail_views)
                """)
                .param("cid", cid)
                .param("bucketStart", bucketStart)
                .param("searchClicks", searchClicks)
                .param("detailViews", detailViews)
                .update();
    }
}
