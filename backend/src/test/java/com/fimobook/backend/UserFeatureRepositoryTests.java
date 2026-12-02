package com.fimobook.backend;

import com.fimobook.backend.auth.AuthRepository;
import com.fimobook.backend.community.CommunityPolicyService;
import com.fimobook.backend.community.CommunityRepository;
import com.fimobook.backend.player.FavoritePlayerRepository;
import com.fimobook.backend.player.PlayerRepository;
import com.fimobook.backend.review.ReviewRepository;
import com.fimobook.backend.squad.SquadController;
import com.fimobook.backend.squad.SquadRepository;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.JdbcTemplate;

@SpringBootTest(properties = "fimo.price-refresh.enabled=false")
@EnabledIfEnvironmentVariable(named = "FIMO_DB_TEST", matches = "true")
class UserFeatureRepositoryTests {

    private static final long TEST_CID = 22901979L;

    @Autowired
    private JdbcTemplate jdbcTemplate;

    @Autowired
    private AuthRepository authRepository;

    @Autowired
    private ReviewRepository reviewRepository;

    @Autowired
    private SquadRepository squadRepository;

    @Autowired
    private CommunityRepository communityRepository;

    @Autowired
    private FavoritePlayerRepository favoritePlayerRepository;

    @Autowired
    private PlayerRepository playerRepository;

    @Autowired
    private CommunityPolicyService communityPolicyService;

    @Test
    void reusesTheSameSocialIdentityWithoutMergingDifferentProvidersByEmail() {
        String subject = "social-test-" + System.nanoTime();
        String sharedEmail = subject + "@fimobook.local";
        var googleUser = authRepository.findOrCreateSocial(AuthRepository.SocialProvider.GOOGLE,
                subject, sharedEmail, "구글검증");
        var kakaoUser = authRepository.findOrCreateSocial(AuthRepository.SocialProvider.KAKAO,
                subject, sharedEmail, "카카오검증");
        try {
            var secondGoogleLogin = authRepository.findOrCreateSocial(AuthRepository.SocialProvider.GOOGLE,
                    subject, sharedEmail, "바뀌지않음");
            assertThat(secondGoogleLogin.id()).isEqualTo(googleUser.id());
            assertThat(secondGoogleLogin.displayName()).isEqualTo("구글검증");
            assertThat(kakaoUser.id()).isNotEqualTo(googleUser.id());
            assertThat(googleUser.email()).isNull();
            assertThat(kakaoUser.email()).isNull();
        } finally {
            authRepository.delete(googleUser.id());
            authRepository.delete(kakaoUser.id());
        }
    }

    @Test
    void enforcesOneReviewAndOneReactionPerUserAndPersistsSquad() {
        String email = "repository-test-" + System.nanoTime() + "@fimobook.local";
        jdbcTemplate.update("""
                INSERT INTO users (email, password_hash, display_name)
                VALUES (?, 'unused-test-hash', '저장소검증')
                """, email);
        long userId = jdbcTemplate.queryForObject("SELECT id FROM users WHERE email=?", Long.class, email);
        String otherEmail = "repository-test-other-" + System.nanoTime() + "@fimobook.local";
        jdbcTemplate.update("""
                INSERT INTO users (email, password_hash, display_name)
                VALUES (?, 'unused-test-hash', '차단검증')
                """, otherEmail);
        long otherUserId = jdbcTemplate.queryForObject("SELECT id FROM users WHERE email=?", Long.class, otherEmail);
        List<Long> extraReporterIds = new ArrayList<>();

        try {
            assertThat(communityPolicyService.accepted(userId)).isFalse();
            communityPolicyService.accept(userId);
            assertThat(communityPolicyService.accepted(userId)).isTrue();
            var review = reviewRepository.create(userId, TEST_CID, 5, "자동 테스트");
            assertThat(Duration.between(review.createdAt(), Instant.now()).abs()).isLessThan(Duration.ofSeconds(10));
            assertThatThrownBy(() -> reviewRepository.create(userId, TEST_CID, 4, "중복"))
                    .isInstanceOf(DuplicateKeyException.class);
            assertThat(reviewRepository.react(review.id(), userId, "like").likes()).isEqualTo(1);
            assertThat(reviewRepository.react(review.id(), userId, "like").likes()).isZero();
            assertThat(reviewRepository.report(review.id(), otherUserId, "ABUSE").reportCount()).isEqualTo(1);
            for (int index = 0; index < 4; index++) {
                String reporterEmail = "review-reporter-" + index + "-" + System.nanoTime() + "@fimobook.local";
                jdbcTemplate.update("""
                        INSERT INTO users (email, password_hash, display_name)
                        VALUES (?, 'unused-test-hash', '신고검증')
                        """, reporterEmail);
                long reporterId = jdbcTemplate.queryForObject("SELECT id FROM users WHERE email=?", Long.class, reporterEmail);
                extraReporterIds.add(reporterId);
                var report = reviewRepository.report(review.id(), reporterId, "ABUSE");
                if (index == 3) {
                    assertThat(report.reportCount()).isEqualTo(5);
                    assertThat(report.hidden()).isTrue();
                }
            }
            assertThat(reviewRepository.findByCid(TEST_CID, null)).extracting(ReviewRepository.Review::id)
                    .doesNotContain(review.id());
            assertThat(reviewRepository.update(review.id(), 5, "수정 후 재검토").content()).isEqualTo("수정 후 재검토");
            assertThat(reviewRepository.findByCid(TEST_CID, null)).extracting(ReviewRepository.Review::id)
                    .contains(review.id());

            var squad = squadRepository.saveDefault(userId,
                    List.of(new SquadController.SquadSlotRequest("st", TEST_CID, 7, 8,
                            Map.of("262010", 1), List.of())));
            assertThat(squad).singleElement().satisfies(player -> {
                assertThat(player.cid()).isEqualTo(TEST_CID);
                assertThat(player.slotId()).isEqualTo("st");
                assertThat(player.bimage()).startsWith("/api/assets/");
                assertThat(player.assets().flag()).startsWith("/api/assets/");
                assertThat(player.cardTheme().name()).matches("#[0-9A-Fa-f]{6}");
                assertThat(player.evolutionLevel()).isEqualTo(7);
                assertThat(player.trainingLevel()).isEqualTo(8);
                assertThat(player.skillLevels()).containsEntry("262010", 1);
                assertThat(player.skillBoosts()).isNotEmpty();
            });
            squadRepository.save(userId, 3, "테스트 홀딩", "442_holding", List.of());
            squadRepository.save(userId, 4, "비공개 전술", "433_holding", "PRIVATE", List.of());
            assertThat(squadRepository.findAll(userId)).extracting(SquadRepository.SavedSquad::slotNumber)
                    .containsExactly(1, 3, 4);
            assertThat(squadRepository.findAll(userId).get(1)).satisfies(saved -> {
                assertThat(saved.name()).isEqualTo("테스트 홀딩");
                assertThat(saved.formationId()).isEqualTo("442_holding");
                assertThat(saved.visibility()).isEqualTo("PRIVATE");
                assertThat(saved.players()).isEmpty();
            });
            // Legacy saves start private. Publishing requires the revision observed by a current client.
            assertThat(squadRepository.findPublicByUser(userId)).isEmpty();
            long revision = squadRepository.findAll(userId).get(1).revision();
            squadRepository.save(userId, 3, "테스트 홀딩", "442_holding", "PUBLIC", List.of(), revision);
            assertThat(squadRepository.findPublicByUser(userId))
                    .extracting(SquadRepository.SavedSquad::slotNumber).containsExactly(3);

            long postId = communityRepository.createPost(userId, "FREE", "스쿼드 공유 검증", "자동 테스트 게시글",
                    "433_holding", List.of(new SquadController.SquadSlotRequest("st", TEST_CID, 7, 8,
                            Map.of("262010", 1), List.of())), List.of());
            assertThat(communityRepository.findById(postId)).get().satisfies(post -> {
                assertThat(post.category()).isEqualTo("FREE");
                assertThat(post.hasSquad()).isTrue();
            });
            assertThat(squadRepository.findSharedPost(postId)).singleElement().satisfies(player -> {
                assertThat(player.slotId()).isEqualTo("st");
                assertThat(player.evolutionLevel()).isEqualTo(7);
                assertThat(player.trainingLevel()).isEqualTo(8);
            });
            var comment = communityRepository.createComment(postId, userId, "스쿼드 댓글 검증");
            assertThat(comment.content()).isEqualTo("스쿼드 댓글 검증");
            assertThat(communityRepository.reportComment(comment.id(), otherUserId, "ABUSE").reported()).isTrue();
            extraReporterIds.forEach(reporterId -> communityRepository.reportComment(comment.id(), reporterId, "ABUSE"));
            assertThat(communityRepository.findComments(postId, null)).isEmpty();
            assertThat(communityRepository.toggleLike(postId, userId).likes()).isEqualTo(1);
            assertThat(communityRepository.toggleLike(postId, userId).likes()).isZero();
            assertThat(communityRepository.bookmarkStatus(postId, userId).bookmarked()).isFalse();
            assertThat(communityRepository.toggleBookmark(postId, userId).bookmarked()).isTrue();
            assertThat(communityRepository.bookmarkStatus(postId, userId).bookmarked()).isTrue();
            assertThat(communityRepository.findBookmarkedPosts(userId, 30)).extracting(CommunityRepository.PostSummary::id)
                    .contains(postId);
            assertThat(communityRepository.toggleBookmark(postId, userId).bookmarked()).isFalse();

            assertThat(communityRepository.reportPost(postId, otherUserId, "OTHER").reported()).isTrue();
            assertThat(communityRepository.reportUser(userId, otherUserId, "ABUSE").reported()).isTrue();
            assertThat(communityRepository.blockUser(otherUserId, userId).blocked()).isTrue();
            assertThat(communityRepository.findPosts("FREE", "latest", 50, 0, otherUserId))
                    .extracting(CommunityRepository.PostSummary::id).doesNotContain(postId);
            assertThat(communityRepository.findComments(postId, otherUserId)).isEmpty();
            assertThat(communityRepository.unblockUser(otherUserId, userId).blocked()).isFalse();
            assertThat(communityRepository.findPosts("FREE", "latest", 50, 0, otherUserId))
                    .extracting(CommunityRepository.PostSummary::id).contains(postId);

            assertThatThrownBy(() -> squadRepository.save(userId, 5, "초과 스쿼드", "433_holding", List.of()))
                    .isInstanceOf(org.springframework.web.server.ResponseStatusException.class)
                    .hasMessageContaining("최대 4개");

            assertThat(favoritePlayerRepository.toggle(userId, TEST_CID)).satisfies(result -> {
                assertThat(result.favorite()).isTrue();
                assertThat(result.count()).isEqualTo(1);
            });
            assertThat(favoritePlayerRepository.findCids(userId)).containsExactly(TEST_CID);
            assertThat(favoritePlayerRepository.toggle(userId, TEST_CID)).satisfies(result -> {
                assertThat(result.favorite()).isFalse();
                assertThat(result.count()).isZero();
            });
            assertThat(favoritePlayerRepository.add(userId, TEST_CID).favorite()).isTrue();
            assertThat(favoritePlayerRepository.add(userId, TEST_CID).count()).isEqualTo(1);
            assertThat(playerRepository.findSummariesByCids(favoritePlayerRepository.findCids(userId)))
                    .singleElement()
                    .satisfies(player -> {
                        assertThat(player.cid()).isEqualTo(TEST_CID);
                        assertThat(player.bodyType()).isNotBlank();
                        assertThat(player.subPositions()).isNotNull();
                    });
            assertThat(favoritePlayerRepository.remove(userId, TEST_CID).favorite()).isFalse();
            assertThat(favoritePlayerRepository.remove(userId, TEST_CID).count()).isZero();
        } finally {
            extraReporterIds.forEach(id -> jdbcTemplate.update("DELETE FROM users WHERE id=?", id));
            jdbcTemplate.update("DELETE FROM users WHERE id=?", otherUserId);
            jdbcTemplate.update("DELETE FROM users WHERE id=?", userId);
        }
    }
}
