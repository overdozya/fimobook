package com.fimobook.backend.price;

import java.time.LocalDateTime;

public record PriceRefreshCandidate(
        long cid,
        long pid,
        boolean tradeable,
        int overallRating,
        LocalDateTime priceCheckedAt) {
}
