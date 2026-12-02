package com.fimobook.backend.player;

import java.time.LocalDateTime;

public record PlayerPriceRiser(
        PlayerSummary player,
        long previousPrice,
        long currentPrice,
        double changeRate,
        LocalDateTime observedAt) {
}
