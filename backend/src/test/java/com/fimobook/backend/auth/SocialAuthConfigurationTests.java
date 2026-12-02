package com.fimobook.backend.auth;

import com.fimobook.backend.community.CommunityContentPolicy;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;

import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

class SocialAuthConfigurationTests {
    @Test void missingWebSecretFailsBeforeProviderExchangeOrAccountCreation() {
        var accounts = mock(AuthRepository.class);
        var service = new SocialAuthService(accounts, mock(CommunityContentPolicy.class), "web-client", "", "");
        assertThatThrownBy(() -> service.authenticateCode(AuthRepository.SocialProvider.GOOGLE,
                "unused-code", "web-client", "https://example.com/auth", "unused-verifier", null))
                .isInstanceOfSatisfying(ResponseStatusException.class,
                        error -> assertThat(error.getStatusCode()).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE));
        verifyNoInteractions(accounts);
    }

    @Test void nativeTokenValidationDoesNotRequireAWebClientSecret() {
        var service = new SocialAuthService(mock(AuthRepository.class), mock(CommunityContentPolicy.class), "native-client", "", "");
        assertThatThrownBy(() -> service.authenticateIdToken(AuthRepository.SocialProvider.GOOGLE,
                "not-a-token", null, null))
                .isInstanceOfSatisfying(ResponseStatusException.class,
                        error -> assertThat(error.getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED));
    }
}
