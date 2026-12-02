package com.fimobook.backend.player;

public final class EvolutionRules {

    private static final int[] CUMULATIVE_INCREASES = {
            0, 2, 4, 7, 10, 13, 16, 19, 22, 25, 28, 31, 34, 39, 48, 60
    };

    private EvolutionRules() {
    }

    public static int increase(int level) {
        return CUMULATIVE_INCREASES[Math.max(0, Math.min(15, level))];
    }
}
