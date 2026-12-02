package com.fimobook.backend.web;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class AppAdsController {
    private final String publisherId;

    public AppAdsController(@Value("${fimo.ads.admob-publisher-id:}") String publisherId) {
        this.publisherId = publisherId == null ? "" : publisherId.trim();
        if (!this.publisherId.isEmpty() && (!this.publisherId.matches("pub-[0-9]{16}")
                || this.publisherId.equals("pub-0000000000000000")
                || this.publisherId.equals("pub-3940256099942544"))) {
            throw new IllegalArgumentException("FIMO_ADMOB_PUBLISHER_ID must be a valid AdMob publisher ID");
        }
    }

    @GetMapping(value = "/app-ads.txt", produces = MediaType.TEXT_PLAIN_VALUE)
    public ResponseEntity<String> appAds() {
        if (publisherId.isEmpty()) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body("");
        }
        return ResponseEntity.ok().body("google.com, " + publisherId + ", DIRECT, f08c47fec0942fa0\n");
    }
}
