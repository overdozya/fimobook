package com.fimobook.backend.tool;

public record PrimeExchangeEntry(
        long cid,
        String playerName,
        int ovr,
        String position,
        String playerImage,
        String backgroundImage,
        int enhancementLevel,
        String group,
        int tokenCount,
        String playerClass,
        long price,
        long pricePerToken) {
}
