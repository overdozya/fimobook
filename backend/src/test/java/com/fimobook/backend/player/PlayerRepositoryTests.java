package com.fimobook.backend.player;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;

@SpringBootTest(properties = "fimo.price-refresh.enabled=false")
@EnabledIfEnvironmentVariable(named = "FIMO_DB_TEST", matches = "true")
class PlayerRepositoryTests {

    @Autowired
    private PlayerRepository playerRepository;

    @Autowired
    private SkillBoostCatalogService skillBoostCatalogService;

    @Autowired
    private JdbcTemplate jdbcTemplate;

    @Test
    void findsCruijffCardsWithVueCompatibleFields() {
        var players = playerRepository.findByPlayerNameContaining("크루이프");

        assertThat(players).isNotEmpty();
        assertThat(players).allSatisfy(player -> {
            assertThat(player.path("playerKor").asString()).contains("크루이프");
            assertThat(player.path("cid").asLong()).isPositive();
            assertThat(player.path("pid").asLong()).isEqualTo(242522);
            assertThat(player.path("ovr").asInt()).isPositive();
            assertThat(player.path("position").asString()).isNotBlank();
            assertThat(player.path("pimage").asString()).isNotBlank();
            assertThat(player.path("bimage").asString()).isNotBlank();
            assertThat(player.path("pimage").asString()).startsWith("/api/assets/");
            assertThat(player.path("bimage").asString()).startsWith("/api/assets/");
            assertThat(player.path("assets").path("flag").asString()).startsWith("/api/assets/");
            assertThat(player.path("cardTheme").path("name").asString()).matches("#[0-9A-Fa-f]{6}");
            assertThat(player.path("noTrade").asInt()).isZero();
            assertThat(player.has("ACC")).isTrue();
            assertThat(player.has("n8Price0")).isTrue();
            assertThat(player.path("Trait").isArray()).isTrue();
        });
    }

    @Test
    void findsCardDetailByCid() {
        var player = playerRepository.findByCid(22901979L);
        long currentPrice = jdbcTemplate.queryForObject("""
                SELECT price
                  FROM card_prices_current
                 WHERE cid = 22901979 AND enhancement_level = 0
                """, Long.class);

        assertThat(player).isPresent();
        assertThat(player.orElseThrow().path("playerKor").asString()).isEqualTo("요한 크루이프");
        assertThat(player.orElseThrow().path("n8Price0").asLong()).isEqualTo(currentPrice);
        assertThat(player.orElseThrow().path("classes").isArray()).isTrue();
        assertThat(player.orElseThrow().path("classes").get(0).path("imageUrl").asString())
                .startsWith("/api/assets/");
        assertThat(player.orElseThrow().path("Trait").get(0).path("iconUrl").asString())
                .startsWith("/api/assets/");
        assertThat(player.orElseThrow().path("playStyles").get(0).path("iconUrl").asString())
                .startsWith("/api/assets/");
    }

    @Test
    void readsPriceHistoryInChronologicalOrder() {
        var history = playerRepository.findPriceHistory(22901979L, 0, 60);

        assertThat(history).isNotEmpty().hasSizeLessThanOrEqualTo(33).isSortedAccordingTo(
                java.util.Comparator.comparing(PlayerPriceHistoryPoint::observedAt));
        assertThat(history.get(history.size() - 1).price()).isPositive();
    }

    @Test
    @Transactional
    void returnsDistinctPlayersWithRealPriceRises() {
        long currentPrice = jdbcTemplate.queryForObject("""
                SELECT price
                  FROM card_prices_current
                 WHERE cid = 22901979 AND enhancement_level = 0
                """, Long.class);
        jdbcTemplate.update("DELETE FROM card_price_history WHERE cid = 22901979 AND enhancement_level = 0");
        jdbcTemplate.update("""
                INSERT INTO card_price_history (cid, enhancement_level, price, observed_at)
                VALUES (22901979, 0, ?, UTC_TIMESTAMP() - INTERVAL 1 MINUTE),
                       (22901979, 0, ?, UTC_TIMESTAMP())
                """, Math.max(100_000L, currentPrice - 1_000_000L), currentPrice);

        var risers = playerRepository.findPriceRisers(0, 8);

        assertThat(risers).isNotEmpty().hasSizeLessThanOrEqualTo(8);
        assertThat(risers).extracting(riser -> riser.player().pid()).doesNotHaveDuplicates();
        assertThat(risers).allSatisfy(riser -> {
            assertThat(riser.currentPrice()).isGreaterThan(riser.previousPrice());
            assertThat(riser.changeRate()).isPositive();
            assertThat(riser.player().price()).isEqualTo(riser.currentPrice());
        });
    }

    @Test
    void filtersCardsThroughManyToManyClassMembership() {
        var criteria = new PlayerSearchCriteria(
                "조 콜", List.of(), List.of("PROGRAM_ICONS"),
                List.of(), List.of(), List.of(), "", null, List.of(), List.of(), List.of(), true, null, null,
                null, null, null, null,
                0, null, null, List.of(), List.of(), "ovrDesc", 0, 20);

        var result = playerRepository.search(criteria);

        assertThat(result.totalElements()).isPositive();
        assertThat(result.players()).allSatisfy(player ->
                assertThat(player.classes()).anySatisfy(playerClass ->
                        assertThat(playerClass.path("id").asString()).isEqualTo("PROGRAM_ICONS")));
    }

    @Test
    void defaultsPaginatedSearchToTradeableCards() {
        var criteria = new PlayerSearchCriteria(
                "", List.of(), List.of(),
                List.of(), List.of(), List.of(), "", null, List.of(), List.of(), List.of(), null, null, null,
                null, null, null, null,
                0, null, null, List.of(), List.of(), "ovrDesc", 0, 50);

        var result = playerRepository.search(criteria);
        long tradeableCards = jdbcTemplate.queryForObject("""
                SELECT COUNT(*)
                  FROM players
                 WHERE is_active = TRUE AND is_tradeable = TRUE
                """, Long.class);

        assertThat(result.totalElements()).isEqualTo(tradeableCards);
        assertThat(result.players()).hasSize(50).allMatch(PlayerSummary::tradeable);
        assertThat(result.players()).allSatisfy(player -> {
            assertThat(player.assets()).isNotNull();
            assertThat(player.cardTheme().name()).matches("#[0-9A-Fa-f]{6}");
            assertThat(player.playStyleSlotMaxLevels()).isNotNull();
            assertThat(player.staticPlayStyles()).isNotNull();
        });
    }

    @Test
    void filtersByFootHeightAndWeightWithoutSchemaChanges() {
        var criteria = new PlayerSearchCriteria(
                "", List.of(), List.of(),
                List.of(), List.of(), List.of(), "both", 5, List.of(), List.of(), List.of(), true, null, null,
                180, 185, 70, 80,
                0, null, null, List.of(), List.of(), "ovrDesc", 0, 20);

        var result = playerRepository.search(criteria);
        long expected = jdbcTemplate.queryForObject("""
                SELECT COUNT(*)
                  FROM players
                 WHERE is_active = TRUE
                   AND is_tradeable = TRUE
                   AND weak_foot_rating = 5
                   AND height_cm BETWEEN 180 AND 185
                   AND weight_kg BETWEEN 70 AND 80
                """, Long.class);

        assertThat(result.totalElements()).isEqualTo(expected).isPositive();
    }

    @Test
    void filtersByMultiplePositionsWithOrSemantics() {
        var criteria = new PlayerSearchCriteria(
                "", List.of("ST", "LW"), List.of(),
                List.of(), List.of(), List.of(), "", null, List.of(), List.of(), List.of(), true, null, null,
                null, null, null, null,
                0, null, null, List.of(), List.of(), "ovrDesc", 0, 20);

        var result = playerRepository.search(criteria);
        var potentialPositionSkillIds = skillBoostCatalogService.potentialPositionSkillIds();
        var skillIdPlaceholders = String.join(",", java.util.Collections.nCopies(
                potentialPositionSkillIds.size(), "?"));
        long expected = jdbcTemplate.queryForObject("""
                SELECT COUNT(*)
                  FROM players p
                 WHERE p.is_active = TRUE
                   AND p.is_tradeable = TRUE
                   AND (p.primary_position IN ('ST', 'LW')
                        OR (p.potential_position REGEXP '(^|[ ,/])(ST|LW)([ ,/]|$)'
                            AND EXISTS (SELECT 1 FROM card_skills unlock_skill
                                         WHERE unlock_skill.cid = p.cid
                                           AND unlock_skill.skill_id IN (%s))))
                """.formatted(skillIdPlaceholders), Long.class, potentialPositionSkillIds.toArray());

        assertThat(result.totalElements()).isEqualTo(expected).isPositive();
    }

    @Test
    void explicitUntradeableSearchRemainsAvailableForDiagnostics() {
        var criteria = new PlayerSearchCriteria(
                "", List.of(), List.of(),
                List.of(), List.of(), List.of(), "", null, List.of(), List.of(), List.of(), false, null, null,
                null, null, null, null,
                0, null, null, List.of(), List.of(), "ovrDesc", 0, 20);

        var result = playerRepository.search(criteria);

        assertThat(result.totalElements()).isPositive();
        assertThat(result.players()).isNotEmpty().allMatch(player -> !player.tradeable());
    }

    @Test
    void filtersByWorkRateStaminaAndSkillMoveRating() {
        var criteria = new PlayerSearchCriteria(
                "", List.of(), List.of(), List.of(), List.of(), List.of(), "", null,
                List.of(6), List.of(9), List.of(4), true, null, null,
                null, null, null, null,
                0, null, null, List.of(), List.of(), "ovrDesc", 0, 20);

        var result = playerRepository.search(criteria);
        long expected = jdbcTemplate.queryForObject("""
                SELECT COUNT(*)
                  FROM players
                 WHERE is_active = TRUE
                   AND is_tradeable = TRUE
                   AND att_work_rate = 2
                   AND def_work_rate = 0
                   AND stamina_stat BETWEEN 81 AND 90
                   AND skill_moves_level = 3
                """, Long.class);

        assertThat(result.totalElements()).isEqualTo(expected).isPositive();
    }

    @Test
    void appliesSelectedEvolutionLevelToSearchOvr() {
        var criteria = new PlayerSearchCriteria(
                "크루이프", List.of(), List.of(), List.of(), List.of(), List.of(), "", null,
                List.of(), List.of(), List.of(), true, null, null,
                null, null, null, null,
                7, null, null, List.of(), List.of(), "ovrDesc", 0, 20);

        var result = playerRepository.search(criteria);

        assertThat(result.players()).isNotEmpty().allSatisfy(player -> {
            int baseOvr = jdbcTemplate.queryForObject(
                    "SELECT overall_rating FROM players WHERE cid=?", Integer.class, player.cid());
            assertThat(player.ovr()).isEqualTo(baseOvr + EvolutionRules.increase(7));
            assertThat(player.priceLevel()).isEqualTo(7);
        });
    }
}
