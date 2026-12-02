package com.fimobook.backend.player;

import java.time.LocalDateTime;

public record PlayerPriceHistoryPoint(long price, LocalDateTime observedAt) {
}
