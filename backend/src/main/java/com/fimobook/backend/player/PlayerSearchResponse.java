package com.fimobook.backend.player;

import java.util.List;

public record PlayerSearchResponse(
        List<PlayerSummary> players,
        int page,
        int size,
        long totalElements,
        int totalPages) {
}
