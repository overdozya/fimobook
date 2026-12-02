package com.fimobook.backend;

import com.fimobook.backend.auth.JwtService;
import com.fimobook.backend.auth.RefreshTokenRetentionService;
import com.fimobook.backend.auth.RefreshTokenService;
import com.fimobook.backend.squad.SquadConflictException;
import com.fimobook.backend.squad.SquadRepository;
import com.fimobook.backend.support.PublicServiceRequestRepository;
import com.fimobook.backend.support.PublicServiceRequestRetentionService;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.server.ResponseStatusException;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = {"fimo.price-refresh.enabled=false", "fimo.ads.admob-publisher-id=pub-1234567890123456"})
@EnabledIfEnvironmentVariable(named = "FIMO_DB_TEST", matches = "true")
class ReleaseOperationsTests {
    @Autowired JdbcTemplate jdbc;
    @Autowired SquadRepository squads;
    @Autowired PublicServiceRequestRepository requests;
    @Autowired PublicServiceRequestRetentionService requestRetention;
    @Autowired RefreshTokenService tokens;
    @Autowired RefreshTokenRetentionService tokenRetention;
    @Autowired JwtService jwt;
    @LocalServerPort int port;
    final List<Long> users = new ArrayList<>();
    final List<String> requestIds = new ArrayList<>();

    long user() {
        String email = "ops-" + java.util.UUID.randomUUID() + "@fimobook.local";
        jdbc.update("INSERT INTO users(email,password_hash,display_name) VALUES (?,'unused','운영검증')", email);
        long id = jdbc.queryForObject("SELECT id FROM users WHERE email=?", Long.class, email);
        users.add(id);
        return id;
    }

    String deletionRequest() {
        String id = requests.create(PublicServiceRequestRepository.RequestType.ACCOUNT_DELETION,
                PublicServiceRequestRepository.Provider.GOOGLE, "검증계정", "test@example.com", "삭제 요청");
        requestIds.add(id);
        return id;
    }

    @AfterEach void cleanup() {
        for (String id : requestIds) jdbc.update("DELETE FROM public_service_requests WHERE request_id=?", id);
        for (long id : users) jdbc.update("DELETE FROM users WHERE id=?", id);
    }

    HttpResponse<String> get(String path, Long userId) throws Exception {
        var request = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + path)).timeout(Duration.ofSeconds(10));
        if (userId != null) request.header("Authorization", "Bearer " + jwt.create(userId));
        return HttpClient.newHttpClient().send(request.GET().build(), HttpResponse.BodyHandlers.ofString());
    }

    @Test void publicSellerFileIsAnonymousButPrivateRequestQueueRequiresAdministrator() throws Exception {
        assertThat(get("/app-ads.txt", null).statusCode()).isEqualTo(200);
        assertThat(get("/api/admin/moderation/public-requests", null).statusCode()).isEqualTo(401);
        long ordinary = user();
        assertThat(get("/api/admin/moderation/public-requests", ordinary).statusCode()).isEqualTo(403);
        jdbc.update("UPDATE users SET is_admin=TRUE WHERE id=?", ordinary);
        String id = deletionRequest();
        assertThat(get("/api/admin/moderation/public-requests", ordinary).body()).contains(id);
    }

    @Test void deletionCompletionRequiresVerificationAndExplicitConfirmationAndCannotBeOverwritten() {
        long admin = user();
        String id = deletionRequest();
        assertThatThrownBy(() -> requests.update(id, "PENDING", "COMPLETED", "처리완료", true, admin))
                .isInstanceOfSatisfying(ResponseStatusException.class, e -> assertThat(e.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST));
        requests.update(id, "PENDING", "VERIFYING", "본인 확인 진행", false, admin);
        assertThatThrownBy(() -> requests.update(id, "VERIFYING", "COMPLETED", "처리완료", false, admin))
                .isInstanceOfSatisfying(ResponseStatusException.class, e -> assertThat(e.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST));
        var completed = requests.update(id, "VERIFYING", "COMPLETED", "본인 확인 및 계정 삭제 완료", true, admin);
        assertThat(completed.resolvedAt()).isNotNull();
        assertThat(requests.listOpen(200)).noneMatch(item -> item.requestId().equals(id));
        assertThatThrownBy(() -> requests.update(id, "VERIFYING", "REJECTED", "동시 요청", false, admin))
                .isInstanceOfSatisfying(ResponseStatusException.class, e -> assertThat(e.getStatusCode()).isEqualTo(HttpStatus.CONFLICT));
        jdbc.update("UPDATE public_service_requests SET resolved_at=DATE_SUB(NOW(), INTERVAL 31 DAY) WHERE request_id=?", id);
        requestRetention.deleteResolvedRequestsPastRetention();
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM public_service_requests WHERE request_id=?", Integer.class, id)).isZero();
    }

    @Test void tokenCleanupKeepsLiveAndRecentlyRevokedSessionsUntilExpiry() {
        long owner = user();
        tokens.create(owner);
        tokens.revoke(tokens.create(owner));
        tokens.create(owner);
        long expiredId = jdbc.queryForObject("SELECT MAX(id) FROM auth_refresh_tokens WHERE user_id=?", Long.class, owner);
        jdbc.update("UPDATE auth_refresh_tokens SET expires_at=DATE_SUB(NOW(), INTERVAL 1 SECOND) WHERE id=?", expiredId);
        tokenRetention.deleteExpiredTokens();
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM auth_refresh_tokens WHERE user_id=?", Integer.class, owner)).isEqualTo(2);
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM auth_refresh_tokens WHERE id=?", Integer.class, expiredId)).isZero();
    }

    @Test void concurrentSquadCreationAcceptsOnlyOneWriterAndStaleSavePreservesPrivateState() throws Exception {
        long owner = user();
        var executor = Executors.newFixedThreadPool(2);
        var start = new CountDownLatch(1);
        try {
            var tasks = java.util.stream.IntStream.range(0, 2).mapToObj(index -> executor.submit(() -> {
                start.await(5, TimeUnit.SECONDS);
                try { squads.save(owner, 1, "스쿼드", "433_holding", "PRIVATE", List.of(), 0L); return true; }
                catch (SquadConflictException expected) { return false; }
            })).toList();
            start.countDown();
            int accepted = 0;
            for (var task : tasks) if (task.get(10, TimeUnit.SECONDS)) accepted++;
            assertThat(accepted).isEqualTo(1);
        } finally { executor.shutdownNow(); }
        var saved = squads.findAll(owner).get(0);
        assertThat(saved.revision()).isEqualTo(1);
        assertThatThrownBy(() -> squads.save(owner, 1, "오래된 스쿼드", "442", "PUBLIC", List.of(), 0L))
                .isInstanceOf(SquadConflictException.class);
        assertThat(squads.findAll(owner).get(0).visibility()).isEqualTo("PRIVATE");
        // Old clients still advance the revision, so a new client detects their writes.
        var legacy = squads.save(owner, 1, "이전 앱 저장", "442", "PUBLIC", List.of());
        assertThat(legacy.revision()).isEqualTo(2);
        assertThat(legacy.visibility()).isEqualTo("PRIVATE");
        assertThatThrownBy(() -> squads.save(owner, 1, "충돌", "442", "PUBLIC", List.of(), 1L))
                .isInstanceOf(SquadConflictException.class);
        var published = squads.save(owner, 1, "명시적으로 공개", "442", "PUBLIC", List.of(), 2L);
        assertThat(published.visibility()).isEqualTo("PUBLIC");
        assertThat(squads.save(owner, 2, "구형 앱의 새 스쿼드", "442", "PUBLIC", List.of()).visibility())
                .isEqualTo("PRIVATE");
    }
}
