package com.fimobook.backend.player;

import java.util.List;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/player-metadata")
public class PlayerMetadataController {

    private final PlayerMetadataRepository repository;
    private final SkillBoostCatalogService skillBoostCatalogService;

    public PlayerMetadataController(PlayerMetadataRepository repository,
            SkillBoostCatalogService skillBoostCatalogService) {
        this.repository = repository;
        this.skillBoostCatalogService = skillBoostCatalogService;
    }

    @GetMapping("/play-styles/attachable")
    public tools.jackson.databind.JsonNode attachablePlayStyles() {
        return skillBoostCatalogService.attachablePlayStyles();
    }

    @GetMapping
    public PlayerFilterMetadata filters() {
        return repository.filters();
    }

    @GetMapping("/teams")
    public List<FilterOption> teams(
            @RequestParam(required = false) Long leagueId,
            @RequestParam(defaultValue = "") String name,
            @RequestParam(defaultValue = "100") int limit) {
        return repository.teams(leagueId, name.trim(), Math.min(Math.max(limit, 1), 200));
    }
}
