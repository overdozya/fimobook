package com.fimobook.backend.player;

import tools.jackson.databind.JsonNode;

public record PlayerSummary(
        long cid,
        long pid,
        JsonNode classes,
        String playerKor,
        String playerEng,
        int ovr,
        String position,
        String team,
        String league,
        String nation,
        String pimage,
        String bimage,
        PlayerCardAssets assets,
        CardVisualTheme cardTheme,
        boolean tradeable,
        long n8Price0,
        int priceLevel,
        long price,
        JsonNode playStyleSlotMaxLevels,
        JsonNode staticPlayStyles,
        JsonNode staticPlayStylesOrg,
        Integer height,
        Integer weight,
        Integer mainFoot,
        Integer weakFoot,
        String skillMovesName,
        String bodyType,
        JsonNode subPositions) {
}
