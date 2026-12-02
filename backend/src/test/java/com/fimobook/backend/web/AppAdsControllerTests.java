package com.fimobook.backend.web;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

class AppAdsControllerTests {
    @Test void missingPublisherDoesNotAdvertiseAnInventedSeller() {
        var response = new AppAdsController("").appAds();
        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
        assertThat(response.getBody()).isEmpty();
    }

    @Test void configuredPublisherProducesOneAuthorizedSellerRecord() {
        assertThat(new AppAdsController("pub-1234567890123456").appAds().getBody())
                .isEqualTo("google.com, pub-1234567890123456, DIRECT, f08c47fec0942fa0\n");
    }

    @Test void rejectsAppIdsAndAdditionalInjectedSellerLines() {
        for (String invalid : java.util.List.of("ca-app-pub-1234567890123456~1234567890",
                "pub-1234567890123456\nmalicious.example, x, DIRECT", "pub-123",
                "pub-0000000000000000", "pub-3940256099942544")) {
            assertThatThrownBy(() -> new AppAdsController(invalid)).isInstanceOf(IllegalArgumentException.class);
        }
    }
}
