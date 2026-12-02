package com.fimobook.backend.squad;

import com.fimobook.backend.player.CardVisualTheme;
import com.fimobook.backend.player.CardVisualThemeService;
import com.fimobook.backend.player.PlayerCardAssets;
import com.fimobook.backend.player.SkillBoostCatalogService;
import com.fimobook.backend.web.AssetUrlResolver;

import java.util.List;
import java.util.Map;

import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import tools.jackson.core.JacksonException;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

@Repository
public class SquadRepository {

    public record SquadPlayer(String slotId, long cid, long pid, String playerKor, int ovr,
            String position, String pimage, String bimage, PlayerCardAssets assets,
            CardVisualTheme cardTheme, long n8Price0, int evolutionLevel,
            int trainingLevel,
            String potentialPosition, JsonNode skillInfo, JsonNode skillBoosts,
            JsonNode playStyleSlotMaxLevels, JsonNode staticPlayStyles, JsonNode staticPlayStylesOrg,
            Map<String, Integer> skillLevels, List<String> configuredPlayStyles) {
    }

    public record SavedSquad(int slotNumber, String name, String formationId, String visibility,
            List<SquadPlayer> players, long revision) {
    }

    private final JdbcClient jdbcClient;
    private final AssetUrlResolver assetUrlResolver;
    private final CardVisualThemeService cardVisualThemeService;
    private final JsonMapper jsonMapper;
    private final SkillBoostCatalogService skillBoostCatalogService;

    public SquadRepository(JdbcClient jdbcClient, AssetUrlResolver assetUrlResolver,
            CardVisualThemeService cardVisualThemeService, JsonMapper jsonMapper,
            SkillBoostCatalogService skillBoostCatalogService) {
        this.jdbcClient = jdbcClient;
        this.assetUrlResolver = assetUrlResolver;
        this.cardVisualThemeService = cardVisualThemeService;
        this.jsonMapper = jsonMapper;
        this.skillBoostCatalogService = skillBoostCatalogService;
    }

    public List<SquadPlayer> findDefault(long userId) {
        return findPlayers(userId, 1);
    }

    public List<SavedSquad> findAll(long userId) {
        return jdbcClient.sql("""
                SELECT slot_number, name, formation_id, visibility, revision
                  FROM squads
                 WHERE user_id=:userId
                 ORDER BY slot_number
                """).param("userId", userId).query((rs, rowNum) -> new SavedSquad(
                        rs.getInt("slot_number"), rs.getString("name"), rs.getString("formation_id"), rs.getString("visibility"),
                        findPlayers(userId, rs.getInt("slot_number")), rs.getLong("revision"))).list();
    }

    public List<SavedSquad> findPublicByUser(long userId) {
        return jdbcClient.sql("""
                SELECT slot_number, name, formation_id, visibility, revision
                  FROM squads
                 WHERE user_id=:userId AND visibility='PUBLIC'
                 ORDER BY slot_number
                """).param("userId", userId).query((rs, rowNum) -> new SavedSquad(
                        rs.getInt("slot_number"), rs.getString("name"), rs.getString("formation_id"),
                        rs.getString("visibility"), findPlayers(userId, rs.getInt("slot_number")), rs.getLong("revision"))).list();
    }

    private List<SquadPlayer> findPlayers(long userId, int slotNumber) {
        return jdbcClient.sql("""
                SELECT sp.slot_id, sp.evolution_level, sp.training_level, sp.skill_levels, sp.configured_play_styles,
                       p.cid, p.pid, p.player_name_kor, p.overall_rating,
                       p.primary_position, p.player_image_url, p.background_image_url,
                       p.potential_position, p.raw_data,
                       n.flag_url, t.logo_url AS team_logo_url, l.logo_url AS league_logo_url,
                       COALESCE(JSON_VALUE(p.prices_data, '$.n8Price0'), 0) AS base_price
                  FROM squads s
                  JOIN squad_players sp ON sp.squad_id = s.id
                  JOIN players p ON p.cid = sp.cid
                  LEFT JOIN nations n ON n.nation_id = p.nationality_id
                  LEFT JOIN teams t ON t.team_id = p.team_id
                  LEFT JOIN leagues l ON l.league_id = p.league_id
                 WHERE s.user_id = :userId AND s.slot_number = :slotNumber
                """).param("userId", userId).param("slotNumber", slotNumber)
                .query((rs, rowNum) -> {
                    JsonNode raw = readTree(rs.getString("raw_data"));
                    JsonNode skillInfo = raw.path("skillInfo").deepCopy();
                    return new SquadPlayer(rs.getString("slot_id"), rs.getLong("cid"),
                            rs.getLong("pid"), rs.getString("player_name_kor"), rs.getInt("overall_rating"),
                            rs.getString("primary_position"), assetUrlResolver.resolve(rs.getString("player_image_url")),
                            assetUrlResolver.resolve(rs.getString("background_image_url")),
                            new PlayerCardAssets(assetUrlResolver.resolve(rs.getString("flag_url")),
                                    assetUrlResolver.resolve(rs.getString("team_logo_url")),
                                    assetUrlResolver.resolve(rs.getString("league_logo_url"))),
                            cardVisualThemeService.resolve(rs.getString("background_image_url")), rs.getLong("base_price"),
                            rs.getInt("evolution_level"), rs.getInt("training_level"), rs.getString("potential_position"), skillInfo,
                            skillBoostCatalogService.definitionsFor(skillInfo, raw.path("skillStyleId").asString("")),
                            raw.path("playStyleSlotMaxLevels").deepCopy(), raw.path("staticPlayStyles").deepCopy(),
                            raw.path("staticPlayStyles_org").deepCopy(), readMap(rs.getString("skill_levels")),
                            readList(rs.getString("configured_play_styles")));
                })
                .list();
    }

    public List<SquadPlayer> findSharedPost(long postId) {
        return jdbcClient.sql("""
                SELECT sp.slot_id, sp.evolution_level, sp.training_level, sp.skill_levels, sp.configured_play_styles,
                       p.cid, p.pid, p.player_name_kor, p.overall_rating,
                       p.primary_position, p.player_image_url, p.background_image_url,
                       p.potential_position, p.raw_data,
                       n.flag_url, t.logo_url AS team_logo_url, l.logo_url AS league_logo_url,
                       COALESCE(JSON_VALUE(p.prices_data, '$.n8Price0'), 0) AS base_price
                  FROM community_post_squad_players sp
                  JOIN players p ON p.cid = sp.cid
                  LEFT JOIN nations n ON n.nation_id = p.nationality_id
                  LEFT JOIN teams t ON t.team_id = p.team_id
                  LEFT JOIN leagues l ON l.league_id = p.league_id
                 WHERE sp.post_id = :postId
                """).param("postId", postId)
                .query((rs, rowNum) -> {
                    JsonNode raw = readTree(rs.getString("raw_data"));
                    JsonNode skillInfo = raw.path("skillInfo").deepCopy();
                    return new SquadPlayer(rs.getString("slot_id"), rs.getLong("cid"),
                            rs.getLong("pid"), rs.getString("player_name_kor"), rs.getInt("overall_rating"),
                            rs.getString("primary_position"), assetUrlResolver.resolve(rs.getString("player_image_url")),
                            assetUrlResolver.resolve(rs.getString("background_image_url")),
                            new PlayerCardAssets(assetUrlResolver.resolve(rs.getString("flag_url")),
                                    assetUrlResolver.resolve(rs.getString("team_logo_url")),
                                    assetUrlResolver.resolve(rs.getString("league_logo_url"))),
                            cardVisualThemeService.resolve(rs.getString("background_image_url")), rs.getLong("base_price"),
                            rs.getInt("evolution_level"), rs.getInt("training_level"), rs.getString("potential_position"), skillInfo,
                            skillBoostCatalogService.definitionsFor(skillInfo, raw.path("skillStyleId").asString("")),
                            raw.path("playStyleSlotMaxLevels").deepCopy(), raw.path("staticPlayStyles").deepCopy(),
                            raw.path("staticPlayStyles_org").deepCopy(), readMap(rs.getString("skill_levels")),
                            readList(rs.getString("configured_play_styles")));
                }).list();
    }

    @Transactional
    public List<SquadPlayer> saveDefault(long userId, List<SquadController.SquadSlotRequest> slots) {
        return save(userId, 1, "스쿼드 1", "433_holding", slots).players();
    }

    @Transactional
    public SavedSquad save(long userId, int slotNumber, String name, String formationId,
            List<SquadController.SquadSlotRequest> slots) {
        return save(userId, slotNumber, name, formationId, "PUBLIC", slots);
    }

    @Transactional
    public SavedSquad save(long userId, int slotNumber, String name, String formationId, String visibility,
            List<SquadController.SquadSlotRequest> slots) {
        return save(userId, slotNumber, name, formationId, visibility, slots, null);
    }

    @Transactional
    public SavedSquad save(long userId, int slotNumber, String name, String formationId, String visibility,
            List<SquadController.SquadSlotRequest> slots, Long expectedRevision) {
        if (slotNumber < 1 || slotNumber > SquadController.MAX_SAVED_SQUADS) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "스쿼드는 최대 4개까지 저장할 수 있습니다.");
        }
        if (slots.size() > 11 || slots.stream().map(SquadController.SquadSlotRequest::slotId).distinct().count() != slots.size()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "스쿼드 슬롯이 올바르지 않습니다.");
        }
        if (!slots.isEmpty()) {
            List<Long> cids = slots.stream().map(SquadController.SquadSlotRequest::cid).toList();
            String placeholders = String.join(",", java.util.Collections.nCopies(cids.size(), "?"));
            List<Long> pids = jdbcClient.sql("SELECT pid FROM players WHERE cid IN (" + placeholders + ")")
                    .params(cids).query(Long.class).list();
            if (pids.size() != cids.size() || pids.stream().distinct().count() != pids.size()) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "존재하지 않거나 같은 선수가 중복되었습니다.");
            }
        }

        // Lock the owner even when the slot does not exist yet. This serializes both
        // first creation and updates, including old clients that omit a revision.
        jdbcClient.sql("SELECT id FROM users WHERE id=:id FOR UPDATE").param("id", userId)
                .query(Long.class).optional().orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.UNAUTHORIZED, "로그인이 필요합니다."));
        long currentRevision = jdbcClient.sql("SELECT revision FROM squads WHERE user_id=:userId AND slot_number=:slotNumber FOR UPDATE")
                .param("userId", userId).param("slotNumber", slotNumber).query(Long.class).optional().orElse(0L);
        if (expectedRevision != null && expectedRevision != currentRevision) throw new SquadConflictException();
        if (expectedRevision == null && "PUBLIC".equals(visibility)) {
            // Legacy clients cannot prove they saw the current privacy setting.
            // Their stale cache must never republish an existing private squad,
            // and a newly created legacy slot starts private until an updated app publishes it.
            visibility = jdbcClient.sql("SELECT visibility FROM squads WHERE user_id=:userId AND slot_number=:slotNumber")
                    .param("userId", userId).param("slotNumber", slotNumber)
                    .query(String.class).optional().orElse("PRIVATE");
        }
        long nextRevision = Math.addExact(currentRevision, 1);
        jdbcClient.sql("""
                INSERT INTO squads (user_id, slot_number, name, formation_id, visibility, revision)
                VALUES (:userId, :slotNumber, :name, :formationId, :visibility, :revision)
                ON DUPLICATE KEY UPDATE name=VALUES(name), formation_id=VALUES(formation_id), visibility=VALUES(visibility), revision=VALUES(revision)
                """).param("userId", userId).param("slotNumber", slotNumber)
                .param("name", name).param("formationId", formationId).param("visibility", visibility)
                .param("revision", nextRevision).update();
        long squadId = jdbcClient.sql("SELECT id FROM squads WHERE user_id=:userId AND slot_number=:slotNumber")
                .param("userId", userId).param("slotNumber", slotNumber).query(Long.class).single();
        jdbcClient.sql("DELETE FROM squad_players WHERE squad_id=:squadId")
                .param("squadId", squadId).update();
        for (var slot : slots) {
            jdbcClient.sql("INSERT INTO squad_players (squad_id, slot_id, cid, evolution_level, training_level, skill_levels, configured_play_styles) VALUES (:squadId, :slotId, :cid, :evolutionLevel, :trainingLevel, :skillLevels, :configuredPlayStyles)")
                    .param("squadId", squadId).param("slotId", slot.slotId()).param("cid", slot.cid())
                    .param("evolutionLevel", slot.normalizedEvolutionLevel())
                    .param("trainingLevel", slot.normalizedTrainingLevel())
                    .param("skillLevels", writeJson(slot.normalizedSkillLevels()))
                    .param("configuredPlayStyles", writeJson(slot.normalizedPlayStyles())).update();
        }
        return new SavedSquad(slotNumber, name, formationId, visibility, findPlayers(userId, slotNumber), nextRevision);
    }

    private JsonNode readTree(String json) {
        if (json == null || json.isBlank()) return jsonMapper.createObjectNode();
        try {
            return jsonMapper.readTree(json);
        } catch (JacksonException error) {
            return jsonMapper.createObjectNode();
        }
    }

    private Map<String, Integer> readMap(String json) {
        if (json == null || json.isBlank()) return Map.of();
        try {
            return jsonMapper.readValue(json, new TypeReference<Map<String, Integer>>() { });
        } catch (JacksonException error) {
            return Map.of();
        }
    }

    private List<String> readList(String json) {
        if (json == null || json.isBlank()) return List.of();
        try {
            return jsonMapper.readValue(json, new TypeReference<List<String>>() { });
        } catch (JacksonException error) {
            return List.of();
        }
    }

    private String writeJson(Object value) {
        try {
            return jsonMapper.writeValueAsString(value);
        } catch (JacksonException error) {
            throw new IllegalArgumentException("스쿼드 설정을 저장할 수 없습니다.", error);
        }
    }
}
