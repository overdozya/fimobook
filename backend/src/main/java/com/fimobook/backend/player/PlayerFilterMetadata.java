package com.fimobook.backend.player;

import java.util.List;

public record PlayerFilterMetadata(
        List<FilterOption> classes,
        List<FilterOption> nations,
        List<FilterOption> leagues,
        List<FilterOption> traits,
        List<FilterOption> playStyles,
        List<FilterOption> skillMoves,
        List<FilterOption> bodyTypes,
        List<FilterOption> skillBoosts) {
}
