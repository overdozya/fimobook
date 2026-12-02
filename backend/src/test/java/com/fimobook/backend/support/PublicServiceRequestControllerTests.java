package com.fimobook.backend.support;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

import jakarta.servlet.http.HttpServletRequest;

class PublicServiceRequestControllerTests {

    @Test
    void createsAccountDeletionRequestWithoutDeletingAnAccount() {
        var repository = mock(PublicServiceRequestRepository.class);
        var servletRequest = requestFrom("203.0.113.10");
        when(repository.create(any(), any(), any(), any(), any())).thenReturn("request-id");
        var controller = new PublicServiceRequestController(repository);

        var response = controller.create(new PublicServiceRequestController.PublicRequest(
                "ACCOUNT_DELETION", "GOOGLE", "member@example.com", "reply@example.com",
                "삭제 요청", true, ""), servletRequest);

        assertThat(response.requestId()).isEqualTo("request-id");
        verify(repository).create(PublicServiceRequestRepository.RequestType.ACCOUNT_DELETION,
                PublicServiceRequestRepository.Provider.GOOGLE, "member@example.com",
                "reply@example.com", "삭제 요청");
    }

    @Test
    void requiresExplicitDeletionConfirmation() {
        var controller = new PublicServiceRequestController(mock(PublicServiceRequestRepository.class));

        assertThatThrownBy(() -> controller.create(new PublicServiceRequestController.PublicRequest(
                "ACCOUNT_DELETION", "KAKAO", "엪모유저", "reply@example.com", null,
                false, null), requestFrom("203.0.113.11")))
                .isInstanceOfSatisfying(ResponseStatusException.class,
                        exception -> assertThat(exception.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST));
    }

    @Test
    void rejectsBotHoneypot() {
        var controller = new PublicServiceRequestController(mock(PublicServiceRequestRepository.class));

        assertThatThrownBy(() -> controller.create(new PublicServiceRequestController.PublicRequest(
                "PRIVACY_INQUIRY", null, null, "reply@example.com", "문의",
                null, "spam.example"), requestFrom("203.0.113.12")))
                .isInstanceOfSatisfying(ResponseStatusException.class,
                        exception -> assertThat(exception.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST));
    }

    private HttpServletRequest requestFrom(String address) {
        HttpServletRequest request = mock(HttpServletRequest.class);
        when(request.getRemoteAddr()).thenReturn(address);
        return request;
    }
}
