package com.fimobook.backend.community;

import com.fimobook.backend.auth.JwtService;
import com.fimobook.backend.auth.RefreshTokenService;
import com.fimobook.backend.review.ReviewRepository;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.Callable;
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
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = {"fimo.price-refresh.enabled=false", "fimo.auth.legacy-login-enabled=false"})
@EnabledIfEnvironmentVariable(named = "FIMO_DB_TEST", matches = "true")
class CommunityReleaseTests {
    @Autowired JdbcTemplate jdbc;
    @Autowired CommunityRepository community;
    @Autowired CommunityReportService reports;
    @Autowired CommunityWriteGuard guard;
    @Autowired ReviewRepository reviews;
    @Autowired ModerationRepository moderation;
    @Autowired CommunityPolicyService policy;
    @Autowired JwtService jwt;
    @Autowired tools.jackson.databind.json.JsonMapper jsonMapper;
    @org.springframework.beans.factory.annotation.Value("${fimo.jwt.secret}") String jwtSecret;
    @Autowired RefreshTokenService refresh;
    @Autowired PlatformTransactionManager transactions;
    @LocalServerPort int port;
    final List<Long> users = new ArrayList<>();
    final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build();

    long user() {
        String email = "release-test-" + java.util.UUID.randomUUID() + "@fimobook.local";
        jdbc.update("INSERT INTO users(email,password_hash,display_name) VALUES (?,'unused-test-hash','출시검증')", email);
        long id = jdbc.queryForObject("SELECT id FROM users WHERE email=?", Long.class, email);
        users.add(id);
        policy.accept(id);
        return id;
    }

    long post(long author, String title, String content) {
        return community.createPost(author, "FREE", title, content, null, List.of(), List.of());
    }

    HttpResponse<String> request(String method, String path, Long userId, String body) throws Exception {
        var builder = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + path))
                .timeout(Duration.ofSeconds(10)).header("Accept", "application/json");
        if (userId != null) builder.header("Authorization", "Bearer " + jwt.create(userId));
        if (body != null) builder.header("Content-Type", "application/json");
        builder.method(method, body == null ? HttpRequest.BodyPublishers.noBody() : HttpRequest.BodyPublishers.ofString(body));
        return http.send(builder.build(), HttpResponse.BodyHandlers.ofString());
    }

    @AfterEach void cleanup() {
        for (long id : users) jdbc.update("DELETE FROM users WHERE id=?", id);
    }

    <T> List<T> simultaneously(List<Callable<T>> operations) throws Exception {
        var pool = Executors.newFixedThreadPool(operations.size());
        var start = new CountDownLatch(1);
        try {
            var futures = operations.stream().map(operation -> pool.submit(() -> {
                if (!start.await(5, TimeUnit.SECONDS)) throw new IllegalStateException("start timeout");
                return operation.call();
            })).toList();
            start.countDown();
            List<T> results = new ArrayList<>();
            for (var future : futures) results.add(future.get(15, TimeUnit.SECONDS));
            return results;
        } finally { pool.shutdownNow(); }
    }

    @Test void concurrentPostsConsumeOnlyOneQuota() throws Exception {
        long author = user();
        List<Callable<Boolean>> writes = new ArrayList<>();
        for (int index = 0; index < 8; index++) {
            String title = "동시 요청 " + index;
            writes.add(() -> {
                try { post(author, title, "동시 등록 검증"); return true; }
                catch (CommunityWriteLimitException error) { assertThat(error.retryAfterSeconds()).isBetween(1L, 60L); return false; }
            });
        }
        assertThat(simultaneously(writes)).filteredOn(Boolean::booleanValue).hasSize(1);
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM community_posts WHERE user_id=?", Integer.class, author)).isEqualTo(1);
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM community_write_events WHERE user_id=?", Integer.class, author)).isEqualTo(1);
    }

    @Test void duplicateContentNormalizesWhitespaceAndFailedTransactionsDoNotConsumeQuota() {
        long author = user();
        var transaction = new TransactionTemplate(transactions);
        assertThatThrownBy(() -> transaction.executeWithoutResult(status -> {
            guard.record(author, CommunityWriteGuard.Action.POST, "롤백할 글");
            throw new IllegalStateException("intentional rollback");
        })).isInstanceOf(IllegalStateException.class);
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM community_write_events WHERE user_id=?", Integer.class, author)).isZero();
        post(author, "ＡＢＣ", "동일한 본문");
        jdbc.update("UPDATE community_write_events SET created_at=DATE_SUB(UTC_TIMESTAMP(), INTERVAL 61 SECOND) WHERE user_id=?", author);
        assertThatThrownBy(() -> post(author, "a b c", "동 일한\u200b 본문"))
                .isInstanceOfSatisfying(CommunityWriteLimitException.class, error -> assertThat(error.code()).isEqualTo("DUPLICATE_CONTENT"));
    }

    @Test void reportingIsIdempotentAndKeepsOriginalReasonDetailsAndModerationDecision() {
        long author = user(), reporter = user(), admin = user();
        long id = post(author, "신고 검증", "내용");
        assertThat(community.reportPost(id, reporter, "SPAM", "반복 광고 설명").reported()).isTrue();
        assertThat(community.reportPost(id, reporter, "OTHER", "덮어쓰기 시도").reported()).isFalse();
        assertThat(moderation.pending(100)).anySatisfy(item -> {
            assertThat(item.targetId()).isEqualTo(id);
            assertThat(item.reason()).isEqualTo("SPAM");
            assertThat(item.details()).isEqualTo("반복 광고 설명");
        });
        moderation.decide("POST", id, "REMOVE", admin);
        assertThatThrownBy(() -> moderation.decide("POST", id, "REMOVE", admin))
                .isInstanceOfSatisfying(ResponseStatusException.class, error -> assertThat(error.getStatusCode()).isEqualTo(HttpStatus.CONFLICT));
        assertThat(community.reportPost(id, reporter, "ABUSE", "재신고").reported()).isFalse();
        assertThat(jdbc.queryForMap("SELECT reason,details,status FROM community_post_reports WHERE post_id=?", id))
                .containsEntry("reason", "SPAM").containsEntry("details", "반복 광고 설명").containsEntry("status", "RESOLVED");
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM community_write_events WHERE user_id=? AND action='REPORT'", Integer.class, reporter)).isEqualTo(1);
    }

    @Test void fiveConcurrentReportersHideOnceAndAdditionalReportsDoNotExtendDeadline() throws Exception {
        long author = user();
        long id = post(author, "동시 신고", "내용");
        List<Callable<CommunityRepository.ReportStatus>> operations = new ArrayList<>();
        for (int index = 0; index < 5; index++) {
            long reporter = user();
            operations.add(() -> community.reportPost(id, reporter, "SPAM", "추가 설명"));
        }
        assertThat(simultaneously(operations)).allSatisfy(status -> assertThat(status.reported()).isTrue());
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM community_post_reports WHERE post_id=?", Integer.class, id)).isEqualTo(5);
        LocalDateTime deadline = jdbc.queryForObject("SELECT hidden_until FROM community_posts WHERE id=?", LocalDateTime.class, id);
        assertThat(deadline).isNotNull();
        assertThat(community.reportPost(id, user(), "OTHER").hidden()).isTrue();
        assertThat(jdbc.queryForObject("SELECT hidden_until FROM community_posts WHERE id=?", LocalDateTime.class, id)).isEqualTo(deadline);
        assertThat(community.isPostPubliclyVisible(id)).isFalse();
    }

    @Test void reportHourlyCapIsSharedAcrossTargetTypes() {
        long author = user(), reporter = user();
        long id = post(author, "횟수 제한", "내용");
        for (int i = 0; i < 30; i++) jdbc.update("INSERT INTO community_write_events(user_id,action,created_at) VALUES (?,'REPORT',UTC_TIMESTAMP())", reporter);
        assertThatThrownBy(() -> community.reportPost(id, reporter, "SPAM"))
                .isInstanceOf(CommunityWriteLimitException.class);
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM community_post_reports WHERE post_id=?", Integer.class, id)).isZero();
    }

    @Test void ratingOnlyEditsKeepReportsAndRemovedReviewsCannotBeRestoredByTheirAuthor() {
        long author = user(), reporter = user(), admin = user();
        var review = reviews.create(author, 22901979L, 5, "후기 검증");
        reviews.report(review.id(), reporter, "ABUSE", "문제 설명");
        jdbc.update("UPDATE reviews SET moderation_status='TEMP_HIDDEN',hidden_until=DATE_ADD(UTC_TIMESTAMP(),INTERVAL 1 DAY) WHERE id=?", review.id());
        reviews.update(review.id(), 4, review.content());
        assertThat(jdbc.queryForObject("SELECT moderation_status FROM reviews WHERE id=?", String.class, review.id())).isEqualTo("TEMP_HIDDEN");
        assertThat(jdbc.queryForObject("SELECT status FROM review_reports WHERE review_id=?", String.class, review.id())).isEqualTo("PENDING");
        moderation.decide("REVIEW", review.id(), "REMOVE", admin);
        assertThatThrownBy(() -> reviews.update(review.id(), 3, "되살리기 시도"))
                .isInstanceOfSatisfying(ResponseStatusException.class, error -> assertThat(error.getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN));
        assertThat(jdbc.queryForObject("SELECT moderation_status FROM reviews WHERE id=?", String.class, review.id())).isEqualTo("REMOVED");
    }

    @Test void reportInputAndMissingTargetsUseClientErrors() throws Exception {
        long author = user(), reporter = user();
        long id = post(author, "입력 검증", "내용");
        String path = "/api/community/posts/" + id + "/report";
        assertThat(request("POST", path, reporter, "{}").statusCode()).isEqualTo(400);
        assertThat(request("POST", path, reporter, "{\"reason\":\"UNKNOWN\"}").statusCode()).isEqualTo(400);
        assertThat(request("POST", path, reporter, "{\"reason\":\"SPAM\",\"details\":\"" + "가".repeat(501) + "\"}").statusCode()).isEqualTo(400);
        assertThat(request("POST", path, author, "{\"reason\":\"SPAM\"}").statusCode()).isEqualTo(400);
        assertThatThrownBy(() -> reports.report(CommunityReportService.Target.USER, Long.MAX_VALUE, reporter, "OTHER", null))
                .isInstanceOfSatisfying(ResponseStatusException.class, error -> assertThat(error.getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND));
        assertThat(request("POST", path, null, "{\"reason\":\"SPAM\"}").statusCode()).isEqualTo(401);
    }

    @Test void hiddenAndBlockedPostsCannotBeReadOrUsedThroughCommentAndReactionEndpoints() throws Exception {
        long author = user(), viewer = user();
        long id = post(author, "숨김 검증", "내용");
        jdbc.update("UPDATE community_posts SET moderation_status='REMOVED' WHERE id=?", id);
        String path = "/api/community/posts/" + id;
        assertThat(request("GET", path + "/comments", viewer, null).statusCode()).isEqualTo(404);
        assertThat(request("POST", path + "/comments", viewer, "{\"content\":\"우회\"}").statusCode()).isEqualTo(404);
        assertThat(request("POST", path + "/like", viewer, null).statusCode()).isEqualTo(404);
        assertThat(request("POST", path + "/comments", author, "{\"content\":\"우회\"}").statusCode()).isEqualTo(404);
        jdbc.update("UPDATE community_posts SET moderation_status='VISIBLE' WHERE id=?", id);
        community.blockUser(viewer, author);
        assertThat(request("GET", path + "/comments", viewer, null).statusCode()).isEqualTo(404);
        assertThat(request("GET", "/api/profiles/" + author, viewer, null).statusCode()).isEqualTo(404);
    }

    @Test void commentDeletionIsOwnerOnlyAndNotFoundIsExplicit() throws Exception {
        long author = user(), other = user();
        long id = post(author, "삭제 검증", "내용");
        var comment = community.createComment(id, author, "내 댓글");
        String path = "/api/community/comments/" + comment.id();
        assertThat(request("DELETE", path, null, null).statusCode()).isEqualTo(401);
        assertThat(request("DELETE", path, other, null).statusCode()).isEqualTo(403);
        assertThat(request("DELETE", path, author, null).statusCode()).isEqualTo(204);
        assertThat(request("DELETE", path, author, null).statusCode()).isEqualTo(404);
    }

    @Test void writeLimitResponseHasRetryHeaderAndAccountDeletionRevokesExistingCredentials() throws Exception {
        long author = user();
        post(author, "먼저 등록", "내용");
        var limited = request("POST", "/api/community/posts", author, "{\"category\":\"FREE\",\"title\":\"두번째 글\",\"content\":\"다른 내용\"}");
        assertThat(limited.statusCode()).isEqualTo(429);
        assertThat(limited.headers().firstValue("Retry-After")).isPresent();
        assertThat(limited.body()).contains("COMMUNITY_RATE_LIMITED", "retryAfterSeconds");
        String existingToken = jwt.create(author), refreshToken = refresh.create(author);
        assertThat(request("DELETE", "/api/auth/me", author, null).statusCode()).isEqualTo(204);
        var tokenRequest = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + "/api/auth/me"))
                .header("Authorization", "Bearer " + existingToken).GET().build();
        assertThat(http.send(tokenRequest, HttpResponse.BodyHandlers.ofString()).statusCode()).isEqualTo(401);
        assertThat(request("POST", "/api/auth/refresh", null, "{\"refreshToken\":\"" + refreshToken + "\"}").statusCode()).isEqualTo(401);
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM community_write_events WHERE user_id=?", Integer.class, author)).isZero();
    }
    @Test void suspensionBlocksPublicReactionsAndWritesButAllowsAccountDeletion() throws Exception {
        long author = user(), suspended = user();
        long id = post(author, "이용 제한 검증", "내용");
        var review = reviews.create(author, 22901979L, 5, "이용 제한 후기");
        jdbc.update("UPDATE users SET community_suspended_until=DATE_ADD(UTC_TIMESTAMP(),INTERVAL 7 DAY) WHERE id=?", suspended);
        assertThat(request("POST", "/api/community/posts/" + id + "/like", suspended, null).statusCode()).isEqualTo(403);
        assertThat(request("POST", "/api/reviews/" + review.id() + "/like", suspended, null).statusCode()).isEqualTo(403);
        assertThatThrownBy(() -> community.createComment(id, suspended, "우회 쓰기"))
                .isInstanceOfSatisfying(ResponseStatusException.class, error -> assertThat(error.getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN));
        assertThat(request("DELETE", "/api/auth/me", suspended, null).statusCode()).isEqualTo(204);
    }

    @Test void reviewReactionCannotExposeHiddenOrBlockedReviewContent() throws Exception {
        long author = user(), viewer = user();
        var review = reviews.create(author, 22901979L, 5, "숨김 후기 내용");
        jdbc.update("UPDATE reviews SET moderation_status='REMOVED' WHERE id=?", review.id());
        var hidden = request("POST", "/api/reviews/" + review.id() + "/like", viewer, null);
        assertThat(hidden.statusCode()).isEqualTo(404);
        assertThat(hidden.body()).doesNotContain("숨김 후기 내용");
        jdbc.update("UPDATE reviews SET moderation_status='VISIBLE' WHERE id=?", review.id());
        community.blockUser(viewer, author);
        assertThat(request("POST", "/api/reviews/" + review.id() + "/like", viewer, null).statusCode()).isEqualTo(404);
    }

    @Test void editWaitingOnAuthorLockUsesCurrentContentAndKeepsReportsForRatingOnlyChange() throws Exception {
        long author = user(), reporter = user();
        var review = reviews.create(author, 22901979L, 5, "수정 전 후기");
        reviews.report(review.id(), reporter, "SPAM");
        var pool = Executors.newSingleThreadExecutor();
        var future = new java.util.concurrent.atomic.AtomicReference<java.util.concurrent.Future<ReviewRepository.Review>>();
        try {
            new TransactionTemplate(transactions).executeWithoutResult(status -> {
                guard.lockUser(author);
                jdbc.update("UPDATE reviews SET content='동시 수정된 후기' WHERE id=?", review.id());
                future.set(pool.submit(() -> reviews.update(review.id(), 4, "동시 수정된 후기")));
                long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(5);
                boolean waiting = false;
                while (System.nanoTime() < deadline && !waiting) {
                    waiting = jdbc.queryForList("SHOW FULL PROCESSLIST").stream().anyMatch(process ->
                            process.get("Info") instanceof String sql && sql.contains("SELECT id FROM users WHERE id=") && sql.contains("FOR UPDATE"));
                    if (!waiting) {
                        try { Thread.sleep(10); }
                        catch (InterruptedException error) { Thread.currentThread().interrupt(); throw new IllegalStateException(error); }
                    }
                }
                assertThat(waiting).as("second edit waits after reading the old version").isTrue();
            });
            assertThat(future.get().get(10, TimeUnit.SECONDS).content()).isEqualTo("동시 수정된 후기");
            assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM review_reports WHERE review_id=? AND status='PENDING'", Integer.class, review.id())).isEqualTo(1);
        } finally { pool.shutdownNow(); }
    }

    @Test void expiredCredentialOnPublicReadReturns401ForRefreshWhileAnonymousReadStillWorks() throws Exception {
        long viewer = user();
        String expired = new JwtService(jwtSecret, -1, jsonMapper).create(viewer);
        var invalid = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + "/api/community/posts?size=1"))
                .header("Authorization", "Bearer " + expired).GET().build();
        assertThat(http.send(invalid, HttpResponse.BodyHandlers.ofString()).statusCode()).isEqualTo(401);
        assertThat(request("GET", "/api/community/posts?size=1", null, null).statusCode()).isEqualTo(200);
    }

}
