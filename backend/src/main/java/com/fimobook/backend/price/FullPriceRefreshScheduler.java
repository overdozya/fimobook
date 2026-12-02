package com.fimobook.backend.price;

import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicBoolean;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import tools.jackson.databind.JsonNode;

/**
 * Refreshes active, tradeable card prices at or above the configured base OVR twice a day.
 *
 * <p>The complete upstream result is collected and validated before MariaDB is
 * touched. This prevents a failed or truncated collection from leaving a
 * partially refreshed market snapshot.</p>
 */
@Component
@ConditionalOnProperty(name = "fimo.price-refresh.enabled", havingValue = "true")
public class FullPriceRefreshScheduler {

    private static final Logger LOGGER = LoggerFactory.getLogger(FullPriceRefreshScheduler.class);
    private static final int PRICE_LEVELS = 16;
    private static final int STAGE_BATCH_CARDS = 250;
    private static final String STAGE_INSERT = """
            INSERT INTO price_refresh_stage (cid, enhancement_level, price)
            VALUES (?, ?, ?)
            """;

    private final JdbcTemplate jdbcTemplate;
    private final SquadMakerPriceClient priceClient;
    private final TransactionTemplate transactionTemplate;
    private final long requestDelayMillis;
    private final int retries;
    private final AtomicBoolean running = new AtomicBoolean(false);

    public FullPriceRefreshScheduler(
            JdbcTemplate jdbcTemplate,
            SquadMakerPriceClient priceClient,
            PlatformTransactionManager transactionManager,
            @Value("${fimo.price-refresh.request-delay-ms:300}") long requestDelayMillis,
            @Value("${fimo.price-refresh.retries:3}") int retries) {
        this.jdbcTemplate = jdbcTemplate;
        this.priceClient = priceClient;
        this.transactionTemplate = new TransactionTemplate(transactionManager);
        this.requestDelayMillis = Math.max(100, requestDelayMillis);
        this.retries = Math.max(0, Math.min(retries, 6));
    }

    @Scheduled(
            cron = "${fimo.price-refresh.full-cron:0 30 3,15 * * *}",
            zone = "${fimo.price-refresh.zone:Asia/Seoul}")
    public void refreshAllTradeablePrices() {
        if (!running.compareAndSet(false, true)) {
            LOGGER.info("Skipped full price refresh because the previous run is still active");
            return;
        }

        String sourceId = UUID.randomUUID().toString();
        LocalDateTime startedAt = utcNow();
        Map<Long, long[]> cards = new LinkedHashMap<>();
        int reportedCount = 0;
        try {
            startRun(sourceId, startedAt);
            CollectionResult result = collectAllTradeableCards(cards);
            reportedCount = result.reportedCount();
            LocalDateTime observedAt = utcNow();
            int matchedCards = applySnapshot(cards, observedAt);
            completeRun(sourceId, reportedCount, matchedCards);
            LOGGER.info(
                    "Full price refresh complete: upstreamCards={}, matchedCards={}, pages={}",
                    reportedCount, matchedCards, result.pageCount());
        } catch (RuntimeException error) {
            failRun(sourceId, reportedCount, cards.size(), error);
            LOGGER.error(
                    "Full price refresh failed before a complete snapshot could be applied "
                            + "(collectedCards={})",
                    cards.size(), error);
        } finally {
            running.set(false);
        }
    }

    private CollectionResult collectAllTradeableCards(Map<Long, long[]> cards) {
        JsonNode first = fetchPageWithRetry(1);
        JsonNode firstData = requirePage(first, 1);
        int totalCount = firstData.path("totalCount").asInt();
        int pageSize = firstData.path("pageSize").asInt();
        if (totalCount <= 0 || pageSize <= 0) {
            throw new IllegalStateException(
                    "SquadMaker returned an invalid tradeable-card count: " + totalCount);
        }
        int pageCount = (totalCount + pageSize - 1) / pageSize;
        addPage(cards, firstData, totalCount, 1);

        for (int page = 2; page <= pageCount; page++) {
            pause(requestDelayMillis);
            JsonNode data = requirePage(fetchPageWithRetry(page), page);
            addPage(cards, data, totalCount, page);
            if (page % 100 == 0 || page == pageCount) {
                LOGGER.info(
                        "Collecting tradeable prices: page {}/{}, uniqueCards={}",
                        page, pageCount, cards.size());
            }
        }

        if (cards.size() != totalCount) {
            throw new IllegalStateException(
                    "Tradeable-card snapshot was incomplete: expected=" + totalCount
                            + ", unique=" + cards.size());
        }
        return new CollectionResult(totalCount, pageCount);
    }

    private JsonNode fetchPageWithRetry(int page) {
        RuntimeException lastError = null;
        for (int attempt = 0; attempt <= retries; attempt++) {
            try {
                return priceClient.fetchTradeablePage(page);
            } catch (RuntimeException error) {
                lastError = error;
                if (attempt == retries || Thread.currentThread().isInterrupted()) {
                    break;
                }
                long backoffMillis = Math.min(8_000, 1_000L << attempt);
                LOGGER.warn(
                        "Retrying SquadMaker tradeable page {} ({}/{}) after {}ms",
                        page, attempt + 1, retries, backoffMillis);
                pause(backoffMillis);
            }
        }
        throw new IllegalStateException("Failed to collect SquadMaker page " + page, lastError);
    }

    private JsonNode requirePage(JsonNode response, int expectedPage) {
        if (response.path("ResultCode").asInt() != 1) {
            throw new IllegalStateException(
                    "SquadMaker page " + expectedPage + " failed: "
                            + response.path("ResultMsg").asString());
        }
        JsonNode data = response.path("ResultData");
        if (!data.path("PlayerList").isArray()) {
            throw new IllegalStateException("SquadMaker page " + expectedPage + " has no PlayerList");
        }
        int actualPage = data.path("pageNo").asInt(expectedPage);
        if (actualPage != expectedPage) {
            throw new IllegalStateException(
                    "SquadMaker returned page " + actualPage + " while requesting " + expectedPage);
        }
        return data;
    }

    private void addPage(
            Map<Long, long[]> cards,
            JsonNode data,
            int expectedTotalCount,
            int page) {
        if (data.path("totalCount").asInt() != expectedTotalCount) {
            throw new IllegalStateException("Tradeable-card count changed while collecting page " + page);
        }
        for (JsonNode card : data.path("PlayerList")) {
            long cid = card.path("cid").asLong();
            if (cid <= 0) {
                throw new IllegalStateException("SquadMaker page " + page + " contains an invalid cid");
            }
            if (card.path("noTrade").asInt() != 0) {
                throw new IllegalStateException(
                        "Tradeable-only search returned a non-tradeable card: cid=" + cid);
            }
            int overallRating = card.path("ovr").asInt();
            if (overallRating < PriceRefreshPolicy.MINIMUM_OVR) {
                throw new IllegalStateException(
                        "OVR-filtered search returned an ineligible card: cid=" + cid
                                + ", ovr=" + overallRating);
            }
            long[] prices = new long[PRICE_LEVELS];
            for (int level = 0; level < PRICE_LEVELS; level++) {
                prices[level] = card.path("n8Price" + level).asLong();
            }
            if (cards.putIfAbsent(cid, prices) != null) {
                throw new IllegalStateException("Duplicate cid in tradeable-card snapshot: " + cid);
            }
        }
    }

    private int applySnapshot(Map<Long, long[]> cards, LocalDateTime observedAt) {
        Integer matched = transactionTemplate.execute(status -> {
            jdbcTemplate.execute("DROP TEMPORARY TABLE IF EXISTS price_refresh_stage");
            jdbcTemplate.execute("""
                    CREATE TEMPORARY TABLE price_refresh_stage (
                        cid BIGINT NOT NULL,
                        enhancement_level TINYINT NOT NULL,
                        price BIGINT NOT NULL,
                        PRIMARY KEY (cid, enhancement_level)
                    ) ENGINE=InnoDB
                    """);
            try {
                stagePrices(cards);
                int matchedCards = jdbcTemplate.queryForObject("""
                        SELECT COUNT(DISTINCT stage.cid)
                         FROM price_refresh_stage stage
                          JOIN players player ON player.cid = stage.cid
                         WHERE player.is_active = TRUE
                           AND player.is_tradeable = TRUE
                           AND player.overall_rating >= ?
                        """, Integer.class, PriceRefreshPolicy.MINIMUM_OVR);
                if (matchedCards <= 0) {
                    throw new IllegalStateException("No collected tradeable cards matched MariaDB");
                }

                jdbcTemplate.update("""
                        INSERT INTO card_price_history (cid, enhancement_level, price, observed_at)
                        SELECT stage.cid, stage.enhancement_level, stage.price, ?
                          FROM price_refresh_stage stage
                          JOIN players player ON player.cid = stage.cid
                          JOIN card_prices_current current_price
                            ON current_price.cid = stage.cid
                           AND current_price.enhancement_level = stage.enhancement_level
                         WHERE player.is_active = TRUE
                           AND player.is_tradeable = TRUE
                           AND player.overall_rating >= ?
                           AND current_price.price <> stage.price
                           AND current_price.observed_at <= ?
                        """, observedAt, PriceRefreshPolicy.MINIMUM_OVR, observedAt);

                jdbcTemplate.update("""
                        INSERT INTO card_prices_current (
                            cid, enhancement_level, price, observed_at, changed_at
                        )
                        SELECT stage.cid, stage.enhancement_level, stage.price, ?, ?
                          FROM price_refresh_stage stage
                          JOIN players player ON player.cid = stage.cid
                         WHERE player.is_active = TRUE
                           AND player.is_tradeable = TRUE
                           AND player.overall_rating >= ?
                        ON DUPLICATE KEY UPDATE
                            changed_at = IF(
                                card_prices_current.observed_at <= VALUES(observed_at)
                                AND card_prices_current.price <> VALUES(price),
                                VALUES(changed_at), card_prices_current.changed_at),
                            price = IF(
                                card_prices_current.observed_at <= VALUES(observed_at),
                                VALUES(price), card_prices_current.price),
                            observed_at = GREATEST(
                                card_prices_current.observed_at, VALUES(observed_at))
                        """, observedAt, observedAt, PriceRefreshPolicy.MINIMUM_OVR);

                jdbcTemplate.update("""
                        UPDATE players player
                        JOIN (
                            SELECT stage.cid,
                                   JSON_OBJECTAGG(
                                       CONCAT('n8Price', stage.enhancement_level),
                                       stage.price
                                   ) AS prices
                              FROM price_refresh_stage stage
                              JOIN players active_player ON active_player.cid = stage.cid
                             WHERE active_player.is_active = TRUE
                               AND active_player.is_tradeable = TRUE
                               AND active_player.overall_rating >= ?
                             GROUP BY stage.cid
                        ) refreshed ON refreshed.cid = player.cid
                           SET player.prices_data = refreshed.prices,
                               player.price_checked_at = ?
                         WHERE player.price_checked_at IS NULL
                            OR player.price_checked_at <= ?
                        """, PriceRefreshPolicy.MINIMUM_OVR, observedAt, observedAt);
                return matchedCards;
            } finally {
                jdbcTemplate.execute("DROP TEMPORARY TABLE IF EXISTS price_refresh_stage");
            }
        });
        return matched == null ? 0 : matched;
    }

    private void stagePrices(Map<Long, long[]> cards) {
        List<Map.Entry<Long, long[]>> entries = new ArrayList<>(cards.entrySet());
        for (int start = 0; start < entries.size(); start += STAGE_BATCH_CARDS) {
            int end = Math.min(start + STAGE_BATCH_CARDS, entries.size());
            List<Object[]> rows = new ArrayList<>((end - start) * PRICE_LEVELS);
            for (int index = start; index < end; index++) {
                Map.Entry<Long, long[]> card = entries.get(index);
                for (int level = 0; level < PRICE_LEVELS; level++) {
                    rows.add(new Object[] { card.getKey(), level, card.getValue()[level] });
                }
            }
            jdbcTemplate.batchUpdate(STAGE_INSERT, rows);
        }
    }

    private void startRun(String sourceId, LocalDateTime startedAt) {
        jdbcTemplate.update("""
                INSERT INTO data_sync_runs (
                    sync_type, source_id, status, processed_count,
                    inserted_count, updated_count, started_at
                ) VALUES ('PRICE_FULL', ?, 'RUNNING', 0, 0, 0, ?)
                """, sourceId, startedAt);
    }

    private void completeRun(String sourceId, int reportedCount, int matchedCards) {
        jdbcTemplate.update("""
                UPDATE data_sync_runs
                   SET status = 'COMPLETED', reported_count = ?, processed_count = ?,
                       updated_count = ?, completed_at = ?
                 WHERE sync_type = 'PRICE_FULL' AND source_id = ?
                """, reportedCount, reportedCount, matchedCards, utcNow(), sourceId);
    }

    private void failRun(String sourceId, int reportedCount, int processedCount, RuntimeException error) {
        try {
            jdbcTemplate.update("""
                    UPDATE data_sync_runs
                       SET status = 'FAILED', reported_count = ?, processed_count = ?,
                           error_message = ?, completed_at = ?
                     WHERE sync_type = 'PRICE_FULL' AND source_id = ?
                    """, reportedCount == 0 ? null : reportedCount, processedCount,
                    abbreviate(rootMessage(error)), utcNow(), sourceId);
        } catch (RuntimeException loggingError) {
            LOGGER.warn("Failed to persist the price-refresh failure", loggingError);
        }
    }

    private void pause(long milliseconds) {
        try {
            Thread.sleep(milliseconds);
        } catch (InterruptedException error) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException("Price refresh was interrupted", error);
        }
    }

    private String rootMessage(Throwable error) {
        Throwable root = error;
        while (root.getCause() != null) {
            root = root.getCause();
        }
        return root.getMessage() == null ? root.getClass().getSimpleName() : root.getMessage();
    }

    private String abbreviate(String value) {
        return value.length() <= 1000 ? value : value.substring(0, 1000);
    }

    private LocalDateTime utcNow() {
        return LocalDateTime.now(ZoneOffset.UTC).withNano(0);
    }

    private record CollectionResult(int reportedCount, int pageCount) {
    }
}
