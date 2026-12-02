package com.fimobook.backend.profile;

import com.fimobook.backend.community.CommunityContentPolicy;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.web.server.ResponseStatusException;

class ProfileNicknameTests {

    @Test
    void rejectsSexualNicknameAtProfileEndpointBeforeWritingToDatabase() {
        var controller = new ProfileController(null, null, new CommunityContentPolicy(""),
                null, null, null, null);
        var authentication = new UsernamePasswordAuthenticationToken(1L, null);

        assertThatThrownBy(() -> controller.updateDisplayName(authentication,
                new ProfileController.DisplayNameUpdateRequest("섹_스왕")))
                .isInstanceOfSatisfying(ResponseStatusException.class, error -> {
                    assertThat(error.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
                    assertThat(error.getReason()).contains("닉네임");
                });
    }
}
