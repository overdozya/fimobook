package com.fimobook.backend.profile;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

class ProfileRepositoryTests {

    @Test
    void calculatesExperienceAndLevelFromActualActivity() {
        var activity = new ProfileRepository.Activity(5, 2, 2, 4, 1, 1);

        assertThat(activity.receivedLikes()).isEqualTo(5);
        assertThat(activity.experience()).isEqualTo(150);
        assertThat(activity.level()).isEqualTo(4);
        assertThat(activity.levelExperience()).isZero();
    }

    @Test
    void appliesMinimumLevelWithoutInventingExperience() {
        var activity = new ProfileRepository.Activity(0, 0, 0, 0, 0, 5);

        assertThat(activity.experience()).isZero();
        assertThat(activity.level()).isEqualTo(5);
        assertThat(activity.levelExperience()).isZero();
    }
}
