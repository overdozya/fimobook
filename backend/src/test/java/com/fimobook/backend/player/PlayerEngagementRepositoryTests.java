package com.fimobook.backend.player;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.transaction.annotation.Transactional;

@SpringBootTest(properties = "fimo.price-refresh.enabled=false")
@EnabledIfEnvironmentVariable(named = "FIMO_DB_TEST", matches = "true")
@Transactional
class PlayerEngagementRepositoryTests {

    private static final long CRUIJFF_CID = 22901979L;

    @Autowired
    private PlayerEngagementRepository engagementRepository;

    @Autowired
    private PlayerRepository playerRepository;

    @Test
    void recordsHourlyEngagementAndReturnsActualPopularPlayers() {
        engagementRepository.recordSearchClick(CRUIJFF_CID);
        engagementRepository.recordSearchClick(CRUIJFF_CID);
        engagementRepository.recordDetailView(CRUIJFF_CID);

        var popular = playerRepository.findPopularPlayers(24, 20);

        assertThat(popular).extracting(PlayerSummary::cid).contains(CRUIJFF_CID);
        assertThat(popular).extracting(PlayerSummary::pid).doesNotHaveDuplicates();
    }

    @Test
    void recommendsPositionCompatibleCardsWithinFiveOvr() {
        var target = playerRepository.findByCid(CRUIJFF_CID).orElseThrow();
        var similar = playerRepository.findSimilarPlayers(CRUIJFF_CID, 0, 10);

        assertThat(similar).hasSize(10);
        assertThat(similar).allSatisfy(candidate -> {
            assertThat(candidate.cid()).isNotEqualTo(CRUIJFF_CID);
            assertThat(candidate.pid()).isNotEqualTo(target.path("pid").asLong());
            assertThat(Math.abs(candidate.ovr() - target.path("ovr").asInt())).isLessThanOrEqualTo(5);
            assertThat(candidate.price()).isPositive();
        });
    }

    @Test
    void doesNotRecommendLowWeakFootCardsAheadOfPhysicalSimilarity() {
        int targetWeakFoot = playerRepository.findByCid(CRUIJFF_CID).orElseThrow().path("WFA").asInt();
        var similar = playerRepository.findSimilarPlayers(CRUIJFF_CID, 0, 20);

        assertThat(targetWeakFoot).isEqualTo(5);
        assertThat(similar).isNotEmpty();

        boolean lowerTierStarted = false;
        for (var candidate : similar) {
            int candidateWeakFoot = playerRepository.findByCid(candidate.cid()).orElseThrow().path("WFA").asInt();
            assertThat(candidateWeakFoot).isGreaterThanOrEqualTo(4);
            if (candidateWeakFoot == 4) lowerTierStarted = true;
            if (lowerTierStarted) assertThat(candidateWeakFoot).isEqualTo(4);
        }
    }
}
