package com.fimobook.backend.player;

import java.util.List;
import java.util.Arrays;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import tools.jackson.databind.JsonNode;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/players")

public class PlayerController {

    private static final Logger LOGGER = LoggerFactory.getLogger(PlayerController.class);

    private final PlayerRepository playerRepository;
    private final PlayerEngagementRepository playerEngagementRepository;
    private final SkillBoostCatalogService skillBoostCatalogService;

    public PlayerController(
            PlayerRepository playerRepository,
            PlayerEngagementRepository playerEngagementRepository,
            SkillBoostCatalogService skillBoostCatalogService) {
        this.playerRepository = playerRepository;
        this.playerEngagementRepository = playerEngagementRepository;
        this.skillBoostCatalogService = skillBoostCatalogService;
    }

    @GetMapping
    public List<JsonNode> getPlayers(@RequestParam(defaultValue = "") String name) {
        String query = name.trim();
        return query.isEmpty() ? List.of() : playerRepository.findByPlayerNameContaining(query);
    }

    @GetMapping("/search")
    public PlayerSearchResponse search(
            @RequestParam(defaultValue = "") String name,
            @RequestParam(defaultValue = "") String position,
            @RequestParam(defaultValue = "") String classId,
            @RequestParam(defaultValue = "") String leagueId,
            @RequestParam(defaultValue = "") String teamId,
            @RequestParam(defaultValue = "") String nationId,
            @RequestParam(defaultValue = "") String foot,
            @RequestParam(required = false) Integer weakFoot,
            @RequestParam(defaultValue = "") String workRate,
            @RequestParam(defaultValue = "") String staminaGrade,
            @RequestParam(defaultValue = "") String skillMovesGrade,
            @RequestParam(defaultValue = "") String skillMoveName,
            @RequestParam(defaultValue = "") String bodyType,
            @RequestParam(defaultValue = "") String skillBoostId,
            @RequestParam(defaultValue = "true") Boolean tradeable,
            @RequestParam(required = false) Integer minOvr,
            @RequestParam(required = false) Integer maxOvr,
            @RequestParam(required = false) Integer minHeight,
            @RequestParam(required = false) Integer maxHeight,
            @RequestParam(required = false) Integer minWeight,
            @RequestParam(required = false) Integer maxWeight,
            @RequestParam(defaultValue = "0") int priceLevel,
            @RequestParam(required = false) Long minPrice,
            @RequestParam(required = false) Long maxPrice,
            @RequestParam(defaultValue = "") String traitId,
            @RequestParam(defaultValue = "") String playStyleId,
            @RequestParam(defaultValue = "ovrDesc") String sort,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        int safePage = Math.max(page, 0);
        int safeSize = Math.min(Math.max(size, 1), 50);
        int safePriceLevel = Math.min(Math.max(priceLevel, 0), 15);
        String safeFoot = switch (foot.trim().toLowerCase()) {
            case "right", "left", "both" -> foot.trim().toLowerCase();
            default -> "";
        };
        Integer safeWeakFoot = weakFoot != null && weakFoot >= 1 && weakFoot <= 5 ? weakFoot : null;
        var criteria = new PlayerSearchCriteria(
                name.trim(), stringValues(position, true), stringValues(classId, false),
                longValues(leagueId), longValues(teamId), longValues(nationId),
                safeFoot, safeWeakFoot, intValues(workRate, 0, 8),
                intValues(staminaGrade, 6, 10), intValues(skillMovesGrade, 1, 5),
                stringValues(skillMoveName, false), stringValues(bodyType, false),
                stringValues(skillBoostId, false),
                tradeable, minOvr, maxOvr,
                minHeight, maxHeight, minWeight, maxWeight,
                safePriceLevel, minPrice, maxPrice, longValues(traitId),
                stringValues(playStyleId, false), sort,
                safePage, safeSize);
        return playerRepository.search(criteria);
    }

    private List<String> stringValues(String raw, boolean uppercase) {
        return Arrays.stream(raw.split(","))
                .map(String::trim)
                .filter(value -> !value.isEmpty())
                .map(value -> uppercase ? value.toUpperCase() : value)
                .distinct()
                .limit(50)
                .toList();
    }

    private List<Long> longValues(String raw) {
        return Arrays.stream(raw.split(","))
                .map(String::trim)
                .filter(value -> !value.isEmpty())
                .map(value -> {
                    try {
                        return Long.valueOf(value);
                    } catch (NumberFormatException ignored) {
                        return null;
                    }
                })
                .filter(java.util.Objects::nonNull)
                .distinct()
                .limit(50)
                .toList();
    }

    private List<Integer> intValues(String raw, int min, int max) {
        return Arrays.stream(raw.split(","))
                .map(String::trim)
                .filter(value -> !value.isEmpty())
                .map(value -> {
                    try {
                        return Integer.valueOf(value);
                    } catch (NumberFormatException ignored) {
                        return null;
                    }
                })
                .filter(java.util.Objects::nonNull)
                .filter(value -> value >= min && value <= max)
                .distinct()
                .toList();
    }

    @GetMapping("/popular")
    public List<PlayerSummary> popularPlayers(
            @RequestParam(defaultValue = "24") int hours,
            @RequestParam(defaultValue = "6") int limit) {
        return playerRepository.findPopularPlayers(
                Math.min(Math.max(hours, 1), 168),
                Math.min(Math.max(limit, 1), 20));
    }

    @GetMapping("/{cid}/similar")
    public List<PlayerSummary> similarPlayers(
            @PathVariable long cid,
            @RequestParam(defaultValue = "0") int level,
            @RequestParam(defaultValue = "10") int limit) {
        if (level < 0 || level > 15) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "진화 등급은 0진부터 15진까지입니다.");
        }
        if (!playerRepository.existsActiveCard(cid)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "선수 카드를 찾을 수 없습니다.");
        }
        return playerRepository.findSimilarPlayers(cid, level, Math.min(Math.max(limit, 1), 20));
    }

    @PostMapping("/{cid}/search-click")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void recordSearchClick(@PathVariable long cid) {
        if (!playerRepository.existsActiveCard(cid)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "선수 카드를 찾을 수 없습니다.");
        }
        playerEngagementRepository.recordSearchClick(cid);
    }

    @GetMapping("/{cid}")
    public JsonNode detail(@PathVariable long cid) {
        JsonNode player = playerRepository.findByCid(cid)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "선수 카드를 찾을 수 없습니다."));
        try {
            playerEngagementRepository.recordDetailView(cid);
        } catch (RuntimeException error) {
            LOGGER.warn("Failed to record a detail view for cid={}", cid, error);
        }
        return skillBoostCatalogService.enrich(player);
    }

    @GetMapping("/price-risers")
    public List<PlayerPriceRiser> priceRisers(
            @RequestParam(defaultValue = "0") int level,
            @RequestParam(defaultValue = "8") int limit) {
        if (level < 0 || level > 15) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "진화 등급은 0진부터 15진까지입니다.");
        }
        return playerRepository.findPriceRisers(level, Math.min(Math.max(limit, 1), 30));
    }

    @GetMapping("/price-fallers")
    public List<PlayerPriceRiser> priceFallers(
            @RequestParam(defaultValue = "0") int level,
            @RequestParam(defaultValue = "10") int limit) {
        if (level < 0 || level > 15) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "진화 등급은 0진부터 15진까지입니다.");
        }
        return playerRepository.findPriceFallers(level, Math.min(Math.max(limit, 1), 30));
    }

    @GetMapping("/{cid}/price-history")
    public List<PlayerPriceHistoryPoint> priceHistory(
            @PathVariable long cid,
            @RequestParam(defaultValue = "0") int level) {
        if (level < 0 || level > 15) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "진화 등급은 0진부터 15진까지입니다.");
        }
        if (!playerRepository.existsActiveCard(cid)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "선수 카드를 찾을 수 없습니다.");
        }
        return playerRepository.findPriceHistory(cid, level, 15);
    }
}
