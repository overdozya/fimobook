package com.fimobook.backend.player;

import com.fimobook.backend.price.PriceRefreshCandidate;
import com.fimobook.backend.price.PriceRefreshPolicy;
import com.fimobook.backend.web.AssetUrlResolver;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.TreeMap;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;

@Repository
public class PlayerRepository {

    private static final Set<String> POSITION_CODES = Set.of(
            "ST", "LW", "RW", "LF", "CF", "RF",
            "CAM", "LM", "CM", "RM", "CDM",
            "LWB", "LB", "CB", "RB", "RWB", "GK");

    private static final String SELECT_PLAYERS = """
            SELECT cid, pid,
                   (SELECT JSON_ARRAYAGG(JSON_OBJECT(
                               'id', pc.class_id,
                               'name', pc.class_name,
                               'imageUrl', pc.image_url)
                               ORDER BY pc.class_name)
                      FROM card_classes cc
                      JOIN player_classes pc ON pc.class_id = cc.class_id
                     WHERE cc.cid = players.cid) AS classes_json,
                   player_name_kor, player_name_eng,
                   player_image_url, background_image_url,
                   overall_rating, primary_position, potential_position,
                   team_id, team_name, league_id, league_name,
                   nationality_id, nation_name, height_cm, weight_kg,
                   main_foot, weak_foot_rating, skill_moves_level,
                   skill_moves_name, player_year,
                   (SELECT profile.body_type_raw FROM player_profiles profile
                     WHERE profile.pid = players.pid) AS body_type_raw,
                   (SELECT profile.body_build FROM player_profiles profile
                     WHERE profile.pid = players.pid) AS body_build,
                   (SELECT profile.is_unique_body FROM player_profiles profile
                     WHERE profile.pid = players.pid) AS is_unique_body,
                   is_tradeable, stats_data, prices_data,
                   (SELECT JSON_OBJECTAGG(CONCAT('n8Price', enhancement_level), price)
                      FROM card_prices_current current_price
                     WHERE current_price.cid = players.cid) AS current_prices_json,
                   (SELECT JSON_ARRAYAGG(JSON_OBJECT(
                               'id', t.trait_id,
                               'name', t.trait_name,
                               'iconUrl', t.icon_url)
                               ORDER BY t.trait_id)
                      FROM card_traits ct
                      JOIN traits t ON t.trait_id = ct.trait_id
                     WHERE ct.cid = players.cid) AS traits_json,
                   (SELECT JSON_ARRAYAGG(JSON_OBJECT(
                               'id', ps.play_style_id,
                               'name', COALESCE(ps.play_style_name, ps.play_style_id),
                               'iconUrl', ps.icon_url)
                               ORDER BY cps.slot_order, ps.play_style_id)
                      FROM card_play_styles cps
                      JOIN play_styles ps ON ps.play_style_id = cps.play_style_id
                     WHERE cps.cid = players.cid) AS play_styles_json,
                   traits_data, raw_data
             FROM players
             WHERE LOCATE(:name, player_name_kor) > 0
               AND is_active = TRUE
               AND is_tradeable = TRUE
             ORDER BY overall_rating DESC, cid ASC
             LIMIT 100
            """;

    private static final String SELECT_PLAYER_BY_CID = """
            SELECT cid, pid,
                   (SELECT JSON_ARRAYAGG(JSON_OBJECT(
                               'id', pc.class_id,
                               'name', pc.class_name,
                               'imageUrl', pc.image_url)
                               ORDER BY pc.class_name)
                      FROM card_classes cc
                      JOIN player_classes pc ON pc.class_id = cc.class_id
                     WHERE cc.cid = players.cid) AS classes_json,
                   player_name_kor, player_name_eng,
                   player_image_url, background_image_url,
                   overall_rating, primary_position, potential_position,
                   team_id, team_name, league_id, league_name,
                   nationality_id, nation_name, height_cm, weight_kg,
                   main_foot, weak_foot_rating, skill_moves_level,
                   skill_moves_name, player_year,
                   (SELECT profile.body_type_raw FROM player_profiles profile
                     WHERE profile.pid = players.pid) AS body_type_raw,
                   (SELECT profile.body_build FROM player_profiles profile
                     WHERE profile.pid = players.pid) AS body_build,
                   (SELECT profile.is_unique_body FROM player_profiles profile
                     WHERE profile.pid = players.pid) AS is_unique_body,
                   is_tradeable, stats_data, prices_data,
                   (SELECT JSON_OBJECTAGG(CONCAT('n8Price', enhancement_level), price)
                      FROM card_prices_current current_price
                     WHERE current_price.cid = players.cid) AS current_prices_json,
                   (SELECT JSON_ARRAYAGG(JSON_OBJECT(
                               'id', t.trait_id,
                               'name', t.trait_name,
                               'iconUrl', t.icon_url)
                               ORDER BY t.trait_id)
                      FROM card_traits ct
                      JOIN traits t ON t.trait_id = ct.trait_id
                     WHERE ct.cid = players.cid) AS traits_json,
                   (SELECT JSON_ARRAYAGG(JSON_OBJECT(
                               'id', ps.play_style_id,
                               'name', COALESCE(ps.play_style_name, ps.play_style_id),
                               'iconUrl', ps.icon_url)
                               ORDER BY cps.slot_order, ps.play_style_id)
                      FROM card_play_styles cps
                      JOIN play_styles ps ON ps.play_style_id = cps.play_style_id
                     WHERE cps.cid = players.cid) AS play_styles_json,
                   traits_data, raw_data
              FROM players
             WHERE cid = :cid AND is_active = TRUE
            """;

    private final JdbcClient jdbcClient;
    private final JsonMapper jsonMapper;
    private final AssetUrlResolver assetUrlResolver;
    private final CardVisualThemeService cardVisualThemeService;
    private final SkillBoostCatalogService skillBoostCatalogService;

    public PlayerRepository(
            JdbcClient jdbcClient,
            JsonMapper jsonMapper,
            AssetUrlResolver assetUrlResolver,
            CardVisualThemeService cardVisualThemeService,
            SkillBoostCatalogService skillBoostCatalogService) {
        this.jdbcClient = jdbcClient;
        this.jsonMapper = jsonMapper;
        this.assetUrlResolver = assetUrlResolver;
        this.cardVisualThemeService = cardVisualThemeService;
        this.skillBoostCatalogService = skillBoostCatalogService;
    }

    public List<JsonNode> findByPlayerNameContaining(String name) {
        return jdbcClient.sql(SELECT_PLAYERS)
                .param("name", name)
                .query((resultSet, rowNum) -> toApiJson(resultSet))
                .list();
    }

    public PlayerSearchResponse search(PlayerSearchCriteria criteria) {
        StringBuilder where = new StringBuilder(" WHERE p.is_active = TRUE AND p.is_tradeable = :tradeable AND LOCATE(:name, p.player_name_kor) > 0 ");
        if (!criteria.positions().isEmpty()) {
            if (validPositions(criteria.positions()).isEmpty()) {
                where.append(" AND 1=0 ");
            } else {
                where.append(" AND (p.primary_position IN (:positions) OR ("
                        + "p.potential_position REGEXP :potentialPositionPattern "
                        + "AND EXISTS (SELECT 1 FROM card_skills unlock_skill "
                        + "WHERE unlock_skill.cid=p.cid "
                        + "AND unlock_skill.skill_id IN (:potentialPositionSkillIds)))) ");
            }
        }
        if (!criteria.classIds().isEmpty()) {
            where.append(" AND EXISTS (SELECT 1 FROM card_classes cc WHERE cc.cid=p.cid AND cc.class_id IN (:classIds)) ");
        }
        if (!criteria.leagueIds().isEmpty()) {
            where.append(" AND p.league_id IN (:leagueIds) ");
        }
        if (!criteria.teamIds().isEmpty()) {
            where.append(" AND p.team_id IN (:teamIds) ");
        }
        if (!criteria.nationIds().isEmpty()) {
            where.append(" AND p.nationality_id IN (:nationIds) ");
        }
        switch (criteria.foot()) {
            case "right" -> where.append(" AND p.main_foot = 1 ");
            case "left" -> where.append(" AND p.main_foot = 2 ");
            case "both" -> where.append(" AND p.weak_foot_rating = 5 ");
            default -> { }
        }
        if (criteria.weakFoot() != null) {
            where.append(" AND p.weak_foot_rating = :weakFoot ");
        }
        if (!criteria.workRateCodes().isEmpty()) {
            where.append(" AND (");
            for (int index = 0; index < criteria.workRateCodes().size(); index++) {
                if (index > 0) where.append(" OR ");
                int code = criteria.workRateCodes().get(index);
                where.append("(p.att_work_rate = ").append(code / 3)
                        .append(" AND p.def_work_rate = ").append(code % 3).append(")");
            }
            where.append(") ");
        }
        if (!criteria.staminaGrades().isEmpty()) {
            where.append(" AND (");
            for (int index = 0; index < criteria.staminaGrades().size(); index++) {
                if (index > 0) where.append(" OR ");
                int grade = criteria.staminaGrades().get(index);
                if (grade == 6) where.append("p.stamina_stat <= 60");
                else if (grade == 10) where.append("p.stamina_stat >= 91");
                else where.append("p.stamina_stat BETWEEN ").append((grade - 1) * 10 + 1)
                        .append(" AND ").append(grade * 10);
            }
            where.append(") ");
        }
        if (!criteria.skillMovesGrades().isEmpty()) {
            where.append(" AND p.skill_moves_level IN (:skillMovesLevels) ");
        }
        if (!criteria.skillMoveNames().isEmpty()) {
            where.append(" AND p.skill_moves_name IN (:skillMoveNames) ");
        }
        if (!criteria.bodyTypes().isEmpty()) {
            where.append(" AND EXISTS (SELECT 1 FROM player_profiles profile"
                    + " WHERE profile.pid=p.pid AND profile.body_type_raw IN (:bodyTypes)) ");
        }
        if (!criteria.skillBoostIds().isEmpty()) {
            where.append(" AND EXISTS (SELECT 1 FROM card_skills card_skill"
                    + " WHERE card_skill.cid=p.cid AND card_skill.skill_id IN (:skillBoostIds)) ");
        }
        if (criteria.minOvr() != null) {
            where.append(" AND p.overall_rating + :evolutionIncrease >= :minOvr ");
        }
        if (criteria.maxOvr() != null) {
            where.append(" AND p.overall_rating + :evolutionIncrease <= :maxOvr ");
        }
        if (criteria.minHeight() != null) {
            where.append(" AND p.height_cm >= :minHeight ");
        }
        if (criteria.maxHeight() != null) {
            where.append(" AND p.height_cm <= :maxHeight ");
        }
        if (criteria.minWeight() != null) {
            where.append(" AND p.weight_kg >= :minWeight ");
        }
        if (criteria.maxWeight() != null) {
            where.append(" AND p.weight_kg <= :maxWeight ");
        }
        if (criteria.minPrice() != null) {
            where.append(" AND COALESCE(cp.price, 0) >= :minPrice ");
        }
        if (criteria.maxPrice() != null) {
            where.append(" AND COALESCE(cp.price, 0) <= :maxPrice ");
        }
        if (!criteria.traitIds().isEmpty()) {
            where.append(" AND EXISTS (SELECT 1 FROM card_traits ct WHERE ct.cid=p.cid AND ct.trait_id IN (:traitIds)) ");
        }
        if (!criteria.playStyleIds().isEmpty()) {
            where.append(" AND EXISTS (SELECT 1 FROM card_play_styles cps WHERE cps.cid=p.cid AND cps.play_style_id IN (:playStyleIds)) ");
        }

        String from = """
                 FROM players p
                 LEFT JOIN card_prices_current cp
                   ON cp.cid=p.cid AND cp.enhancement_level=:priceLevel
                 LEFT JOIN card_prices_current cp0
                   ON cp0.cid=p.cid AND cp0.enhancement_level=0
                """;
        var countQuery = bind(jdbcClient.sql("SELECT COUNT(*)" + from + where), criteria);
        long total = countQuery.query(Long.class).single();

        String orderBy = switch (criteria.sort()) {
            case "ovrAsc" -> "p.overall_rating + :evolutionIncrease ASC, p.cid ASC";
            case "priceDesc" -> "COALESCE(cp.price, 0) DESC, p.overall_rating DESC, p.cid ASC";
            case "priceAsc" -> "COALESCE(cp.price, 0) ASC, p.overall_rating DESC, p.cid ASC";
            case "nameAsc" -> "p.player_name_kor ASC, p.overall_rating DESC, p.cid ASC";
            case "diverseDesc" -> "ROW_NUMBER() OVER (PARTITION BY p.background_image_url "
                    + "ORDER BY p.overall_rating DESC, p.cid ASC), p.overall_rating DESC, p.cid ASC";
            default -> "p.overall_rating + :evolutionIncrease DESC, p.cid ASC";
        };

        String select = """
                SELECT p.cid, p.pid,
                       (SELECT JSON_ARRAYAGG(JSON_OBJECT(
                                   'id', pc.class_id,
                                   'name', pc.class_name,
                                   'imageUrl', pc.image_url)
                                   ORDER BY pc.class_name)
                          FROM card_classes cc
                          JOIN player_classes pc ON pc.class_id = cc.class_id
                         WHERE cc.cid = p.cid) AS classes_json,
                       p.player_name_kor, p.player_name_eng,
                       p.overall_rating + :evolutionIncrease AS display_ovr, p.primary_position,
                       p.team_id, p.team_name, p.league_id, p.league_name,
                       p.nationality_id, p.nation_name,
                       p.player_image_url, p.background_image_url, p.is_tradeable,
                       COALESCE(cp0.price, JSON_VALUE(p.prices_data, '$.n8Price0'), 0) AS base_price,
                       COALESCE(cp.price, 0) AS selected_price,
                       JSON_QUERY(p.raw_data, '$.playStyleSlotMaxLevels') AS play_style_slot_levels,
                       JSON_QUERY(p.raw_data, '$.staticPlayStyles') AS static_play_styles,
                       JSON_QUERY(p.raw_data, '$.staticPlayStyles_org') AS original_play_styles,
                       p.height_cm, p.weight_kg, p.main_foot, p.weak_foot_rating,
                       p.skill_moves_name, p.potential_position,
                       (SELECT profile.body_type_raw FROM player_profiles profile
                         WHERE profile.pid=p.pid) AS body_type_raw,
                       (SELECT JSON_ARRAYAGG(card_skill.skill_id)
                          FROM card_skills card_skill
                         WHERE card_skill.cid=p.cid) AS skill_ids
                """;
        var searchQuery = bind(jdbcClient.sql(select + from + where
                + " ORDER BY " + orderBy + " LIMIT :size OFFSET :offset"), criteria)
                .param("size", criteria.size())
                .param("offset", criteria.page() * criteria.size());

        List<PlayerSummary> players = searchQuery
                .query((rs, rowNum) -> {
                    String backgroundImageUrl = rs.getString("background_image_url");
                    return new PlayerSummary(
                            rs.getLong("cid"), rs.getLong("pid"),
                            readClasses(rs.getString("classes_json")),
                            rs.getString("player_name_kor"), rs.getString("player_name_eng"),
                            rs.getInt("display_ovr"), rs.getString("primary_position"),
                            rs.getString("team_name"), rs.getString("league_name"),
                            rs.getString("nation_name"),
                            assetUrlResolver.resolve(rs.getString("player_image_url")),
                            assetUrlResolver.resolve(backgroundImageUrl),
                            cardAssets(rs), cardVisualThemeService.resolve(backgroundImageUrl),
                            rs.getBoolean("is_tradeable"), rs.getLong("base_price"),
                            criteria.priceLevel(), rs.getLong("selected_price"),
                            readJsonArray(rs.getString("play_style_slot_levels")),
                            readJsonArray(rs.getString("static_play_styles")),
                            readJsonArray(rs.getString("original_play_styles")),
                            nullableInt(rs, "height_cm"), nullableInt(rs, "weight_kg"),
                            nullableInt(rs, "main_foot"), nullableInt(rs, "weak_foot_rating"),
                            rs.getString("skill_moves_name"), rs.getString("body_type_raw"),
                            potentialPositions(
                                    rs.getString("potential_position"),
                                    readJsonArray(rs.getString("skill_ids"))));
                })
                .list();

        int totalPages = total == 0 ? 0 : (int) Math.ceil((double) total / criteria.size());
        return new PlayerSearchResponse(players, criteria.page(), criteria.size(), total, totalPages);
    }

    private JsonNode potentialPositions(String rawPositions, JsonNode skillIds) {
        var result = jsonMapper.createArrayNode();
        if (rawPositions == null || rawPositions.isBlank()
                || !skillBoostCatalogService.canUnlockPotentialPosition(skillIds)) {
            return result;
        }
        Set<String> positions = new LinkedHashSet<>();
        for (String position : rawPositions.trim().split("[\\s,/]+")) {
            if (!position.isBlank()) positions.add(position);
        }
        positions.forEach(result::add);
        return result;
    }

    private JdbcClient.StatementSpec bind(JdbcClient.StatementSpec query, PlayerSearchCriteria criteria) {
        query = query.param("name", criteria.name())
                .param("priceLevel", criteria.priceLevel())
                .param("evolutionIncrease", EvolutionRules.increase(criteria.priceLevel()))
                .param("tradeable", criteria.tradeable() == null || criteria.tradeable());
        List<String> positions = validPositions(criteria.positions());
        if (!positions.isEmpty()) {
            query = query.param("positions", positions)
                    .param("potentialPositionPattern", "(^|[ ,/])(" + String.join("|", positions) + ")([ ,/]|$)")
                    .param("potentialPositionSkillIds", skillBoostCatalogService.potentialPositionSkillIds());
        }
        if (!criteria.classIds().isEmpty()) query = query.param("classIds", criteria.classIds());
        if (!criteria.leagueIds().isEmpty()) query = query.param("leagueIds", criteria.leagueIds());
        if (!criteria.teamIds().isEmpty()) query = query.param("teamIds", criteria.teamIds());
        if (!criteria.nationIds().isEmpty()) query = query.param("nationIds", criteria.nationIds());
        if (criteria.weakFoot() != null) query = query.param("weakFoot", criteria.weakFoot());
        if (!criteria.skillMovesGrades().isEmpty()) {
            query = query.param("skillMovesLevels", criteria.skillMovesGrades().stream()
                    .map(grade -> grade - 1).toList());
        }
        if (!criteria.skillMoveNames().isEmpty()) query = query.param("skillMoveNames", criteria.skillMoveNames());
        if (!criteria.bodyTypes().isEmpty()) query = query.param("bodyTypes", criteria.bodyTypes());
        if (!criteria.skillBoostIds().isEmpty()) query = query.param("skillBoostIds", criteria.skillBoostIds());
        if (criteria.minOvr() != null) query = query.param("minOvr", criteria.minOvr());
        if (criteria.maxOvr() != null) query = query.param("maxOvr", criteria.maxOvr());
        if (criteria.minHeight() != null) query = query.param("minHeight", criteria.minHeight());
        if (criteria.maxHeight() != null) query = query.param("maxHeight", criteria.maxHeight());
        if (criteria.minWeight() != null) query = query.param("minWeight", criteria.minWeight());
        if (criteria.maxWeight() != null) query = query.param("maxWeight", criteria.maxWeight());
        if (criteria.minPrice() != null) query = query.param("minPrice", criteria.minPrice());
        if (criteria.maxPrice() != null) query = query.param("maxPrice", criteria.maxPrice());
        if (!criteria.traitIds().isEmpty()) query = query.param("traitIds", criteria.traitIds());
        if (!criteria.playStyleIds().isEmpty()) query = query.param("playStyleIds", criteria.playStyleIds());
        return query;
    }

    private List<String> validPositions(List<String> positions) {
        return positions.stream().filter(POSITION_CODES::contains).distinct().toList();
    }

    public Optional<JsonNode> findByCid(long cid) {
        return jdbcClient.sql(SELECT_PLAYER_BY_CID)
                .param("cid", cid)
                .query((resultSet, rowNum) -> toApiJson(resultSet))
                .optional();
    }

    public List<PlayerSummary> findSummariesByCids(List<Long> cids) {
        if (cids.isEmpty()) return List.of();

        List<PlayerSummary> summaries = jdbcClient.sql("""
                SELECT p.cid, p.pid,
                       (SELECT JSON_ARRAYAGG(JSON_OBJECT(
                                   'id', pc.class_id,
                                   'name', pc.class_name,
                                   'imageUrl', pc.image_url)
                                   ORDER BY pc.class_name)
                          FROM card_classes cc
                          JOIN player_classes pc ON pc.class_id = cc.class_id
                         WHERE cc.cid = p.cid) AS classes_json,
                       p.player_name_kor, p.player_name_eng,
                       p.overall_rating AS display_ovr, p.primary_position,
                       p.team_id, p.team_name, p.league_id, p.league_name,
                       p.nationality_id, p.nation_name,
                       p.player_image_url, p.background_image_url, p.is_tradeable,
                       COALESCE(cp0.price, JSON_VALUE(p.prices_data, '$.n8Price0'), 0) AS base_price,
                       COALESCE(cp0.price, 0) AS selected_price,
                       JSON_QUERY(p.raw_data, '$.playStyleSlotMaxLevels') AS play_style_slot_levels,
                       JSON_QUERY(p.raw_data, '$.staticPlayStyles') AS static_play_styles,
                       JSON_QUERY(p.raw_data, '$.staticPlayStyles_org') AS original_play_styles,
                       p.height_cm, p.weight_kg, p.main_foot, p.weak_foot_rating,
                       p.skill_moves_name, p.potential_position,
                       (SELECT profile.body_type_raw FROM player_profiles profile
                         WHERE profile.pid=p.pid) AS body_type_raw,
                       (SELECT JSON_ARRAYAGG(card_skill.skill_id)
                          FROM card_skills card_skill
                         WHERE card_skill.cid=p.cid) AS skill_ids
                  FROM players p
                  LEFT JOIN card_prices_current cp0
                    ON cp0.cid=p.cid AND cp0.enhancement_level=0
                 WHERE p.cid IN (:cids)
                   AND p.is_active=TRUE
                """)
                .param("cids", cids)
                .query((resultSet, rowNum) -> summaryWithProfileFromResultSet(resultSet, 0))
                .list();

        var byCid = summaries.stream().collect(java.util.stream.Collectors.toMap(PlayerSummary::cid, item -> item));
        return cids.stream().map(byCid::get).filter(java.util.Objects::nonNull).toList();
    }

    public List<PlayerPriceHistoryPoint> findPriceHistory(long cid, int enhancementLevel, int days) {
        var points = new TreeMap<LocalDateTime, Long>();
        jdbcClient.sql("""
                SELECT price, observed_at
                  FROM card_price_history
                 WHERE cid = :cid
                   AND enhancement_level = :enhancementLevel
                   AND observed_at >= TIMESTAMPADD(DAY, :dayOffset, UTC_TIMESTAMP())
                 ORDER BY observed_at ASC
                """)
                .param("cid", cid)
                .param("enhancementLevel", enhancementLevel)
                .param("dayOffset", -days)
                .query((resultSet, rowNum) -> new PlayerPriceHistoryPoint(
                        resultSet.getLong("price"),
                        resultSet.getTimestamp("observed_at").toLocalDateTime()))
                .list()
                .forEach(point -> points.put(point.observedAt(), point.price()));

        jdbcClient.sql("""
                SELECT price, observed_at
                  FROM card_prices_current
                 WHERE cid = :cid AND enhancement_level = :enhancementLevel
                """)
                .param("cid", cid)
                .param("enhancementLevel", enhancementLevel)
                .query((resultSet, rowNum) -> new PlayerPriceHistoryPoint(
                        resultSet.getLong("price"),
                        resultSet.getTimestamp("observed_at").toLocalDateTime()))
                .optional()
                .ifPresent(point -> points.put(point.observedAt(), point.price()));

        List<PlayerPriceHistoryPoint> history = new ArrayList<>(points.size());
        points.forEach((observedAt, price) -> history.add(new PlayerPriceHistoryPoint(price, observedAt)));
        return List.copyOf(history);
    }

    public List<PlayerPriceRiser> findPriceRisers(int enhancementLevel, int limit) {
        return findPriceMovers(enhancementLevel, limit, true);
    }

    public List<PlayerPriceRiser> findPriceFallers(int enhancementLevel, int limit) {
        return findPriceMovers(enhancementLevel, limit, false);
    }

    private List<PlayerPriceRiser> findPriceMovers(int enhancementLevel, int limit, boolean rising) {
        String comparison = rising ? ">" : "<";
        String direction = rising ? "DESC" : "ASC";
        return jdbcClient.sql("""
                WITH ranked_history AS (
                    SELECT history.id, history.cid, history.price, history.observed_at,
                           ROW_NUMBER() OVER (
                               PARTITION BY history.cid
                               ORDER BY history.observed_at DESC, history.id DESC
                           ) AS history_rank
                      FROM card_price_history history
                     WHERE history.enhancement_level = :enhancementLevel
                       AND history.price > 0
                ), recent_changes AS (
                    SELECT current_point.cid,
                           current_point.price AS current_price,
                           previous_point.price AS previous_price,
                           current_point.observed_at
                      FROM ranked_history current_point
                      JOIN ranked_history previous_point
                        ON previous_point.cid = current_point.cid
                       AND previous_point.history_rank = 2
                     WHERE current_point.history_rank = 1
                       AND current_point.price %s previous_point.price
                       AND current_point.price >= 100000
                       AND current_point.observed_at >= UTC_TIMESTAMP() - INTERVAL 1 DAY
                ), distinct_players AS (
                    SELECT player.cid, player.pid, change_row.current_price,
                           change_row.previous_price, change_row.observed_at,
                           ROW_NUMBER() OVER (
                               PARTITION BY player.pid
                               ORDER BY (change_row.current_price - change_row.previous_price)
                                        / change_row.previous_price %s,
                                        change_row.observed_at DESC,
                                        player.overall_rating DESC
                           ) AS player_rank
                      FROM recent_changes change_row
                      JOIN players player ON player.cid = change_row.cid
                      JOIN card_prices_current current_price
                        ON current_price.cid = change_row.cid
                       AND current_price.enhancement_level = :enhancementLevel
                       AND current_price.price = change_row.current_price
                     WHERE player.is_active = TRUE
                       AND player.is_tradeable = TRUE
                       AND player.overall_rating >= :minimumOvr
                )
                SELECT player.cid, player.pid,
                       (SELECT JSON_ARRAYAGG(JSON_OBJECT(
                                   'id', player_class.class_id,
                                   'name', player_class.class_name,
                                   'imageUrl', player_class.image_url)
                                   ORDER BY player_class.class_name)
                          FROM card_classes card_class
                          JOIN player_classes player_class
                            ON player_class.class_id = card_class.class_id
                         WHERE card_class.cid = player.cid) AS classes_json,
                       player.player_name_kor, player.player_name_eng,
                       player.overall_rating, player.primary_position,
                       player.team_id, player.team_name,
                       player.league_id, player.league_name,
                       player.nationality_id, player.nation_name,
                       player.player_image_url, player.background_image_url,
                       player.is_tradeable,
                       rise.current_price, rise.previous_price, rise.observed_at,
                       (rise.current_price - rise.previous_price) * 100.0
                           / rise.previous_price AS change_rate,
                       JSON_QUERY(player.raw_data, '$.playStyleSlotMaxLevels') AS play_style_slot_levels,
                       JSON_QUERY(player.raw_data, '$.staticPlayStyles') AS static_play_styles,
                       JSON_QUERY(player.raw_data, '$.staticPlayStyles_org') AS original_play_styles
                  FROM distinct_players rise
                  JOIN players player ON player.cid = rise.cid
                 WHERE rise.player_rank = 1
                 ORDER BY change_rate %s,
                          rise.current_price - rise.previous_price %s,
                          rise.observed_at DESC
                 LIMIT :limit
                """.formatted(comparison, direction, direction, direction))
                .param("enhancementLevel", enhancementLevel)
                .param("minimumOvr", PriceRefreshPolicy.MINIMUM_OVR)
                .param("limit", limit)
                .query((resultSet, rowNum) -> {
                    String backgroundImageUrl = resultSet.getString("background_image_url");
                    long currentPrice = resultSet.getLong("current_price");
                    PlayerSummary player = new PlayerSummary(
                            resultSet.getLong("cid"), resultSet.getLong("pid"),
                            readClasses(resultSet.getString("classes_json")),
                            resultSet.getString("player_name_kor"),
                            resultSet.getString("player_name_eng"),
                            resultSet.getInt("overall_rating"),
                            resultSet.getString("primary_position"),
                            resultSet.getString("team_name"),
                            resultSet.getString("league_name"),
                            resultSet.getString("nation_name"),
                            assetUrlResolver.resolve(resultSet.getString("player_image_url")),
                            assetUrlResolver.resolve(backgroundImageUrl),
                            cardAssets(resultSet), cardVisualThemeService.resolve(backgroundImageUrl),
                            resultSet.getBoolean("is_tradeable"), currentPrice,
                            enhancementLevel, currentPrice,
                            readJsonArray(resultSet.getString("play_style_slot_levels")),
                            readJsonArray(resultSet.getString("static_play_styles")),
                            readJsonArray(resultSet.getString("original_play_styles")),
                            null, null, null, null, null, null, jsonMapper.createArrayNode());
                    return new PlayerPriceRiser(
                            player,
                            resultSet.getLong("previous_price"),
                            currentPrice,
                            resultSet.getDouble("change_rate"),
                            resultSet.getTimestamp("observed_at").toLocalDateTime());
                })
                .list();
    }

    public List<PlayerSummary> findPopularPlayers(int hours, int limit) {
        return jdbcClient.sql("""
                WITH card_scores AS (
                    SELECT engagement.cid,
                           SUM((engagement.search_clicks * 3 + engagement.detail_views)
                               * GREATEST(1, :hours - TIMESTAMPDIFF(HOUR, engagement.bucket_start, UTC_TIMESTAMP()))) AS popularity_score,
                           SUM(engagement.search_clicks) AS search_clicks,
                           SUM(engagement.detail_views) AS detail_views
                      FROM player_engagement_hourly engagement
                     WHERE engagement.bucket_start >= UTC_TIMESTAMP() - INTERVAL :hours HOUR
                     GROUP BY engagement.cid
                ), distinct_players AS (
                    SELECT score.cid, player.pid, score.popularity_score,
                           ROW_NUMBER() OVER (
                               PARTITION BY player.pid
                               ORDER BY score.popularity_score DESC,
                                        score.search_clicks DESC,
                                        score.detail_views DESC,
                                        player.overall_rating DESC,
                                        player.cid DESC
                           ) AS player_rank
                      FROM card_scores score
                      JOIN players player ON player.cid = score.cid
                     WHERE player.is_active = TRUE
                       AND player.is_tradeable = TRUE
                )
                SELECT player.cid, player.pid,
                       (SELECT JSON_ARRAYAGG(JSON_OBJECT(
                                   'id', player_class.class_id,
                                   'name', player_class.class_name,
                                   'imageUrl', player_class.image_url)
                                   ORDER BY player_class.class_name)
                          FROM card_classes card_class
                          JOIN player_classes player_class
                            ON player_class.class_id = card_class.class_id
                         WHERE card_class.cid = player.cid) AS classes_json,
                       player.player_name_kor, player.player_name_eng,
                       player.overall_rating AS display_ovr, player.primary_position,
                       player.team_id, player.team_name, player.league_id, player.league_name,
                       player.nationality_id, player.nation_name,
                       player.player_image_url, player.background_image_url,
                       player.is_tradeable,
                       COALESCE(current_price.price, JSON_VALUE(player.prices_data, '$.n8Price0'), 0) AS base_price,
                       COALESCE(current_price.price, 0) AS selected_price,
                       JSON_QUERY(player.raw_data, '$.playStyleSlotMaxLevels') AS play_style_slot_levels,
                       JSON_QUERY(player.raw_data, '$.staticPlayStyles') AS static_play_styles,
                       JSON_QUERY(player.raw_data, '$.staticPlayStyles_org') AS original_play_styles
                  FROM distinct_players popular
                  JOIN players player ON player.cid = popular.cid
                  LEFT JOIN card_prices_current current_price
                    ON current_price.cid = player.cid AND current_price.enhancement_level = 0
                 WHERE popular.player_rank = 1
                 ORDER BY popular.popularity_score DESC, player.overall_rating DESC, player.cid DESC
                 LIMIT :limit
                """)
                .param("hours", hours)
                .param("limit", limit)
                .query((resultSet, rowNum) -> summaryFromResultSet(resultSet, 0))
                .list();
    }

    public List<PlayerSummary> findSimilarPlayers(long cid, int enhancementLevel, int limit) {
        var target = jdbcClient.sql("""
                SELECT player.pid, player.primary_position, player.overall_rating,
                       player.height_cm, player.weight_kg, player.weak_foot_rating, player.stats_data,
                       COALESCE(price.price, JSON_VALUE(player.prices_data, CONCAT('$.n8Price', :enhancementLevel)), 0) AS selected_price
                  FROM players player
                  LEFT JOIN card_prices_current price
                    ON price.cid = player.cid AND price.enhancement_level = :enhancementLevel
                 WHERE player.cid = :cid AND player.is_active = TRUE
                """)
                .param("cid", cid)
                .param("enhancementLevel", enhancementLevel)
                .query((resultSet, rowNum) -> new SimilarityTarget(
                        resultSet.getLong("pid"),
                        resultSet.getString("primary_position"),
                        resultSet.getInt("overall_rating"),
                        resultSet.getInt("height_cm"),
                        resultSet.getInt("weight_kg"),
                        resultSet.getInt("weak_foot_rating"),
                        resultSet.getLong("selected_price"),
                        readJsonObject(resultSet.getString("stats_data"))))
                .optional()
                .orElse(null);
        if (target == null) return List.of();

        List<String> statKeys = similarityStatKeys(target.position());
        String statDistance = statKeys.stream()
                .map(key -> "ABS(COALESCE(CAST(JSON_VALUE(player.stats_data, '$." + key
                        + "') AS SIGNED), :stat" + key + ") - :stat" + key + ")")
                .collect(java.util.stream.Collectors.joining(" + "));
        String similarityScore = "(CASE WHEN :targetHeight > 0 AND player.height_cm IS NOT NULL"
                + " THEN ABS(player.height_cm - :targetHeight) * 2.4 ELSE 6 END"
                + " + CASE WHEN :targetWeight > 0 AND player.weight_kg IS NOT NULL"
                + " THEN ABS(player.weight_kg - :targetWeight) * 1.8 ELSE 4 END"
                + " + ABS(player.overall_rating - :targetOvr) * 1.5"
                + " + CASE WHEN player.weak_foot_rating = 5 THEN 0"
                + " ELSE (5 - COALESCE(player.weak_foot_rating, 1)) * 1.25 END"
                + " + ABS(COALESCE(player.weak_foot_rating, 1) - :targetWeakFoot) * 0.75"
                + " + CASE WHEN player.primary_position = :position THEN 0 ELSE 3 END"
                + " + CASE WHEN :targetPrice > 0 AND COALESCE(selected_price.price,"
                + " JSON_VALUE(player.prices_data, CONCAT('$.n8Price', :enhancementLevel)), 0) > 0"
                + " THEN ABS(LN((COALESCE(selected_price.price,"
                + " JSON_VALUE(player.prices_data, CONCAT('$.n8Price', :enhancementLevel))) + 0.0)"
                + " / (:targetPrice + 0.0))) * 1.4 ELSE 2 END"
                + " + (" + statDistance + ") / " + statKeys.size() + " * 0.25)";
        String query = """
                SELECT player.cid, player.pid,
                       (SELECT JSON_ARRAYAGG(JSON_OBJECT(
                                   'id', player_class.class_id,
                                   'name', player_class.class_name,
                                   'imageUrl', player_class.image_url)
                                   ORDER BY player_class.class_name)
                          FROM card_classes card_class
                          JOIN player_classes player_class
                            ON player_class.class_id = card_class.class_id
                         WHERE card_class.cid = player.cid) AS classes_json,
                       player.player_name_kor, player.player_name_eng,
                       player.overall_rating + :evolutionIncrease AS display_ovr,
                       player.primary_position,
                       player.team_id, player.team_name, player.league_id, player.league_name,
                       player.nationality_id, player.nation_name,
                       player.player_image_url, player.background_image_url,
                       player.is_tradeable,
                       COALESCE(base_price.price, JSON_VALUE(player.prices_data, '$.n8Price0'), 0) AS base_price,
                       COALESCE(selected_price.price, JSON_VALUE(player.prices_data, CONCAT('$.n8Price', :enhancementLevel)), 0) AS selected_price,
                       JSON_QUERY(player.raw_data, '$.playStyleSlotMaxLevels') AS play_style_slot_levels,
                       JSON_QUERY(player.raw_data, '$.staticPlayStyles') AS static_play_styles,
                       JSON_QUERY(player.raw_data, '$.staticPlayStyles_org') AS original_play_styles,
                       """ + similarityScore + " AS similarity_score"
                       + " FROM players player"
                       + " LEFT JOIN card_prices_current selected_price ON selected_price.cid = player.cid"
                       + " AND selected_price.enhancement_level = :enhancementLevel"
                       + " LEFT JOIN card_prices_current base_price ON base_price.cid = player.cid"
                       + " AND base_price.enhancement_level = 0"
                       + " LEFT JOIN (SELECT cid, SUM(search_clicks * 3 + detail_views) AS popularity_score"
                       + " FROM player_engagement_hourly WHERE bucket_start >= UTC_TIMESTAMP() - INTERVAL 24 HOUR"
                       + " GROUP BY cid) popularity ON popularity.cid = player.cid"
                       + " WHERE player.is_active = TRUE AND player.is_tradeable = TRUE"
                       + " AND player.cid <> :cid AND player.pid <> :targetPid"
                       + " AND EXISTS (SELECT 1 FROM card_positions position_match"
                       + " WHERE position_match.cid = player.cid AND position_match.position_code = :position)"
                       + " AND player.overall_rating BETWEEN :minOvr AND :maxOvr"
                       + " AND COALESCE(player.weak_foot_rating, 1) >= :minWeakFoot"
                       + " ORDER BY CASE WHEN COALESCE(player.weak_foot_rating, 1) >= :targetWeakFoot"
                       + " THEN 0 ELSE 1 END ASC,"
                       + " similarity_score ASC, popularity.popularity_score DESC, player.overall_rating DESC"
                       + " LIMIT :limit";

        var statement = jdbcClient.sql(query)
                .param("cid", cid)
                .param("targetPid", target.pid())
                .param("position", target.position())
                .param("targetOvr", target.ovr())
                .param("minOvr", Math.max(0, target.ovr() - 5))
                .param("maxOvr", target.ovr() + 5)
                .param("targetHeight", target.height())
                .param("targetWeight", target.weight())
                .param("targetWeakFoot", target.weakFoot() > 0 ? target.weakFoot() : 1)
                .param("minWeakFoot", Math.max(1, (target.weakFoot() > 0 ? target.weakFoot() : 1) - 1))
                .param("targetPrice", target.price())
                .param("enhancementLevel", enhancementLevel)
                .param("evolutionIncrease", EvolutionRules.increase(enhancementLevel))
                .param("limit", limit);
        for (String key : statKeys) {
            statement = statement.param("stat" + key, target.stats().path(key).asInt(0));
        }
        return statement.query((resultSet, rowNum) -> summaryFromResultSet(resultSet, enhancementLevel)).list();
    }

    private List<String> similarityStatKeys(String position) {
        if ("GK".equals(position)) return List.of("GKD", "GKP", "REF", "HAN", "GKK");
        if (List.of("CB", "LB", "RB", "LWB", "RWB").contains(position)) {
            return List.of("ACC", "SPD", "MRK", "STT", "SLT", "AWR", "HEA", "STR", "STA");
        }
        if (List.of("CDM", "CM", "CAM", "LM", "RM").contains(position)) {
            return List.of("ACC", "SPD", "SPA", "LPA", "VIS", "DRI", "BAC", "AGI", "REA", "STR", "STA");
        }
        return List.of("ACC", "SPD", "FIN", "SHO", "LSA", "POS", "DRI", "BAC", "AGI", "STR", "STA");
    }

    private PlayerSummary summaryFromResultSet(java.sql.ResultSet resultSet, int priceLevel)
            throws java.sql.SQLException {
        String backgroundImageUrl = resultSet.getString("background_image_url");
        return new PlayerSummary(
                resultSet.getLong("cid"), resultSet.getLong("pid"),
                readClasses(resultSet.getString("classes_json")),
                resultSet.getString("player_name_kor"), resultSet.getString("player_name_eng"),
                resultSet.getInt("display_ovr"), resultSet.getString("primary_position"),
                resultSet.getString("team_name"), resultSet.getString("league_name"),
                resultSet.getString("nation_name"),
                assetUrlResolver.resolve(resultSet.getString("player_image_url")),
                assetUrlResolver.resolve(backgroundImageUrl),
                cardAssets(resultSet), cardVisualThemeService.resolve(backgroundImageUrl),
                resultSet.getBoolean("is_tradeable"), resultSet.getLong("base_price"),
                priceLevel, resultSet.getLong("selected_price"),
                readJsonArray(resultSet.getString("play_style_slot_levels")),
                readJsonArray(resultSet.getString("static_play_styles")),
                readJsonArray(resultSet.getString("original_play_styles")),
                null, null, null, null, null, null, jsonMapper.createArrayNode());
    }

    private PlayerSummary summaryWithProfileFromResultSet(java.sql.ResultSet resultSet, int priceLevel)
            throws java.sql.SQLException {
        String backgroundImageUrl = resultSet.getString("background_image_url");
        return new PlayerSummary(
                resultSet.getLong("cid"), resultSet.getLong("pid"),
                readClasses(resultSet.getString("classes_json")),
                resultSet.getString("player_name_kor"), resultSet.getString("player_name_eng"),
                resultSet.getInt("display_ovr"), resultSet.getString("primary_position"),
                resultSet.getString("team_name"), resultSet.getString("league_name"),
                resultSet.getString("nation_name"),
                assetUrlResolver.resolve(resultSet.getString("player_image_url")),
                assetUrlResolver.resolve(backgroundImageUrl),
                cardAssets(resultSet), cardVisualThemeService.resolve(backgroundImageUrl),
                resultSet.getBoolean("is_tradeable"), resultSet.getLong("base_price"),
                priceLevel, resultSet.getLong("selected_price"),
                readJsonArray(resultSet.getString("play_style_slot_levels")),
                readJsonArray(resultSet.getString("static_play_styles")),
                readJsonArray(resultSet.getString("original_play_styles")),
                nullableInt(resultSet, "height_cm"), nullableInt(resultSet, "weight_kg"),
                nullableInt(resultSet, "main_foot"), nullableInt(resultSet, "weak_foot_rating"),
                resultSet.getString("skill_moves_name"), resultSet.getString("body_type_raw"),
                potentialPositions(
                        resultSet.getString("potential_position"),
                        readJsonArray(resultSet.getString("skill_ids"))));
    }

    private Integer nullableInt(java.sql.ResultSet resultSet, String column) throws java.sql.SQLException {
        int value = resultSet.getInt(column);
        return resultSet.wasNull() ? null : value;
    }

    private record SimilarityTarget(long pid, String position, int ovr, int height, int weight,
                                    int weakFoot, long price, JsonNode stats) {}

    public boolean existsActiveCard(long cid) {
        return jdbcClient.sql("SELECT COUNT(*) FROM players WHERE cid = :cid AND is_active = TRUE")
                .param("cid", cid)
                .query(Integer.class)
                .single() > 0;
    }

    public Optional<PriceRefreshCandidate> findRefreshCandidate(long cid) {
        return jdbcClient.sql("""
                SELECT cid, pid, is_tradeable, overall_rating, price_checked_at
                  FROM players
                 WHERE cid = :cid AND is_active = TRUE
                """)
                .param("cid", cid)
                .query((resultSet, rowNum) -> {
                    var checked = resultSet.getTimestamp("price_checked_at");
                    LocalDateTime checkedAt = checked == null ? null : checked.toLocalDateTime();
                    return new PriceRefreshCandidate(
                            resultSet.getLong("cid"),
                            resultSet.getLong("pid"),
                            resultSet.getBoolean("is_tradeable"),
                            resultSet.getInt("overall_rating"),
                            checkedAt);
                })
                .optional();
    }

    private JsonNode toApiJson(java.sql.ResultSet resultSet) throws java.sql.SQLException {
        try {
            ObjectNode player = (ObjectNode) jsonMapper.readTree(resultSet.getString("raw_data"));

            player.put("cid", resultSet.getLong("cid"));
            player.put("pid", resultSet.getLong("pid"));
            player.set("classes", readClasses(resultSet.getString("classes_json")));
            put(player, "playerKor", resultSet.getString("player_name_kor"));
            put(player, "playerEng", resultSet.getString("player_name_eng"));
            String backgroundImageUrl = resultSet.getString("background_image_url");
            put(player, "pimage", assetUrlResolver.resolve(resultSet.getString("player_image_url")));
            put(player, "bimage", assetUrlResolver.resolve(backgroundImageUrl));
            player.put("ovr", resultSet.getInt("overall_rating"));
            put(player, "position", resultSet.getString("primary_position"));
            put(player, "potentialPosition", resultSet.getString("potential_position"));
            putNumber(player, "teamid", resultSet, "team_id");
            put(player, "team", resultSet.getString("team_name"));
            putNumber(player, "leagueid", resultSet, "league_id");
            put(player, "league", resultSet.getString("league_name"));
            putNumber(player, "nationality", resultSet, "nationality_id");
            put(player, "nation", resultSet.getString("nation_name"));
            putNumber(player, "height", resultSet, "height_cm");
            putNumber(player, "weight", resultSet, "weight_kg");
            putNumber(player, "mainFoot", resultSet, "main_foot");
            putNumber(player, "WFA", resultSet, "weak_foot_rating");
            putNumber(player, "skillMovesLevel", resultSet, "skill_moves_level");
            put(player, "skillMovesName", resultSet.getString("skill_moves_name"));
            putNumber(player, "PlayerYear", resultSet, "player_year");
            put(player, "bodyType", resultSet.getString("body_type_raw"));
            put(player, "bodyBuild", resultSet.getString("body_build"));
            if (resultSet.getObject("is_unique_body") != null) {
                player.put("isUniqueBody", resultSet.getBoolean("is_unique_body"));
            }
            player.put("noTrade", resultSet.getBoolean("is_tradeable") ? 0 : 1);

            ObjectNode assets = jsonMapper.createObjectNode();
            putAsset(assets, "flag", assetUrl(resultSet, "nationality_id", "/flags/flags_64x64/F_", ".png"));
            putAsset(assets, "team", assetUrl(resultSet, "team_id", "/team_logos/team_logos_64x64/L", ".png"));
            putAsset(assets, "league", assetUrl(resultSet, "league_id", "/league_logos/league_logos_256x256/L", ".png"));
            player.set("assets", assets);
            player.set("cardTheme", jsonMapper.valueToTree(cardVisualThemeService.resolve(backgroundImageUrl)));

            merge(player, resultSet.getString("stats_data"));
            merge(player, resultSet.getString("prices_data"));
            merge(player, resultSet.getString("current_prices_json"));
            JsonNode traits = readAssetArray(resultSet.getString("traits_json"));
            player.set("Trait", traits.isEmpty()
                    ? jsonMapper.readTree(resultSet.getString("traits_data"))
                    : traits);
            player.set("playStyles", readAssetArray(resultSet.getString("play_styles_json")));

            return player;
        } catch (Exception exception) {
            throw new java.sql.SQLException("Failed to map player JSON response", exception);
        }
    }

    private void merge(ObjectNode target, String json) throws Exception {
        if (json == null) {
            return;
        }
        JsonNode source = jsonMapper.readTree(json);
        source.forEachEntry(target::set);
    }

    private JsonNode readJsonArray(String json) throws java.sql.SQLException {
        try {
            return json == null ? jsonMapper.createArrayNode() : jsonMapper.readTree(json);
        } catch (Exception exception) {
            throw new java.sql.SQLException("Failed to parse class memberships", exception);
        }
    }

    private JsonNode readJsonObject(String json) throws java.sql.SQLException {
        try {
            return json == null ? jsonMapper.createObjectNode() : jsonMapper.readTree(json);
        } catch (Exception exception) {
            throw new java.sql.SQLException("Failed to parse player stats", exception);
        }
    }

    private JsonNode readClasses(String json) throws java.sql.SQLException {
        JsonNode classes = readJsonArray(json);
        for (JsonNode playerClass : classes) {
            if (playerClass instanceof ObjectNode objectClass) {
                String imageUrl = objectClass.path("imageUrl").asString(null);
                put(objectClass, "imageUrl", assetUrlResolver.resolve(imageUrl));
            }
        }
        return classes;
    }

    private JsonNode readAssetArray(String json) throws java.sql.SQLException {
        JsonNode assets = readJsonArray(json);
        for (JsonNode asset : assets) {
            if (asset instanceof ObjectNode objectAsset) {
                String imageUrl = objectAsset.path("iconUrl").asString(null);
                put(objectAsset, "iconUrl", assetUrlResolver.resolve(imageUrl));
            }
        }
        return assets;
    }

    private PlayerCardAssets cardAssets(java.sql.ResultSet resultSet) throws java.sql.SQLException {
        return new PlayerCardAssets(
                assetUrl(resultSet, "nationality_id", "/flags/flags_64x64/F_", ".png"),
                assetUrl(resultSet, "team_id", "/team_logos/team_logos_64x64/L", ".png"),
                assetUrl(resultSet, "league_id", "/league_logos/league_logos_256x256/L", ".png"));
    }

    private void put(ObjectNode target, String key, String value) {
        if (value == null) {
            target.putNull(key);
        } else {
            target.put(key, value);
        }
    }

    private void putNumber(ObjectNode target, String key, java.sql.ResultSet resultSet, String column)
            throws java.sql.SQLException {
        long value = resultSet.getLong(column);
        if (resultSet.wasNull()) {
            target.putNull(key);
        } else {
            target.put(key, value);
        }
    }

    private String assetUrl(
            java.sql.ResultSet resultSet, String column, String prefix, String suffix)
            throws java.sql.SQLException {
        long id = resultSet.getLong(column);
        String sourceUrl = resultSet.wasNull()
                ? null
                : "https://fco.vod.nexoncdn.co.kr/jade_assets" + prefix + id + suffix;
        return assetUrlResolver.resolve(sourceUrl);
    }

    private void putAsset(ObjectNode target, String key, String value) {
        if (value == null) {
            target.putNull(key);
        } else {
            target.put(key, value);
        }
    }
}
