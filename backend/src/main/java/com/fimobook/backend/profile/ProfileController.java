package com.fimobook.backend.profile;

import com.fimobook.backend.auth.AuthRepository;
import com.fimobook.backend.community.CommunityContentPolicy;
import com.fimobook.backend.community.CommunityRepository;
import com.fimobook.backend.player.FavoritePlayerRepository;
import com.fimobook.backend.player.PlayerRepository;
import com.fimobook.backend.player.PlayerSummary;
import com.fimobook.backend.review.ReviewRepository;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.regex.Pattern;

import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/profile/me")
public class ProfileController {

    private static final Duration NICKNAME_CHANGE_INTERVAL = Duration.ofDays(30);
    private static final Pattern DISPLAY_NAME_PATTERN = Pattern.compile("[가-힣A-Za-z0-9_]{2,12}");

    public record ProfileResponse(long userId, String email, String displayName, boolean admin, int level,
            long experience, int levelExperience, int nextLevelExperience, long postCount,
            long commentCount, long reviewCount, long receivedLikes, boolean nicknameChangeRequired,
            boolean nicknameChangeAvailable, Instant nicknameChangedAt, Instant nextNicknameChangeAt) {
    }

    public record DisplayNameUpdateRequest(String displayName) {
    }

    private final AuthRepository authRepository;
    private final CommunityRepository communityRepository;
    private final CommunityContentPolicy contentPolicy;
    private final FavoritePlayerRepository favoritePlayerRepository;
    private final PlayerRepository playerRepository;
    private final ProfileRepository profileRepository;
    private final ReviewRepository reviewRepository;

    public ProfileController(AuthRepository authRepository, CommunityRepository communityRepository,
            CommunityContentPolicy contentPolicy,
            FavoritePlayerRepository favoritePlayerRepository, PlayerRepository playerRepository,
            ProfileRepository profileRepository, ReviewRepository reviewRepository) {
        this.authRepository = authRepository;
        this.communityRepository = communityRepository;
        this.contentPolicy = contentPolicy;
        this.favoritePlayerRepository = favoritePlayerRepository;
        this.playerRepository = playerRepository;
        this.profileRepository = profileRepository;
        this.reviewRepository = reviewRepository;
    }

    @GetMapping
    public ProfileResponse profile(Authentication authentication) {
        long userId = userId(authentication);
        var user = authRepository.findById(userId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "사용자를 찾을 수 없습니다."));
        var activity = profileRepository.findActivity(userId);
        return response(user, activity, authRepository.isAdmin(userId));
    }

    @PutMapping("/display-name")
    public ProfileResponse updateDisplayName(Authentication authentication,
            @RequestBody DisplayNameUpdateRequest request) {
        long userId = userId(authentication);
        String displayName = request.displayName() == null ? "" : request.displayName().trim();
        if (!DISPLAY_NAME_PATTERN.matcher(displayName).matches()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "닉네임은 한글, 영문, 숫자, 밑줄로 2~12자까지 사용할 수 있습니다.");
        }
        contentPolicy.validateNickname(displayName);
        if (authRepository.displayNameExists(displayName, userId)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "이미 사용 중인 닉네임입니다.");
        }
        if (!authRepository.updateDisplayNameIfAvailable(userId, displayName)) {
            var current = authRepository.findById(userId)
                    .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "사용자를 찾을 수 없습니다."));
            Instant next = current.displayNameChangedAt() == null ? null
                    : current.displayNameChangedAt().plus(NICKNAME_CHANGE_INTERVAL);
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    next == null ? "닉네임을 변경할 수 없습니다." : "닉네임은 30일마다 변경할 수 있습니다.");
        }
        var user = authRepository.findById(userId).orElseThrow();
        return response(user, profileRepository.findActivity(userId), authRepository.isAdmin(userId));
    }

    @GetMapping("/posts")
    public List<CommunityRepository.PostSummary> posts(Authentication authentication,
            @RequestParam(defaultValue = "30") int limit) {
        return communityRepository.findPostsByUser(userId(authentication), safeLimit(limit));
    }

    @GetMapping("/reviews")
    public List<ReviewRepository.RecentReview> reviews(Authentication authentication,
            @RequestParam(defaultValue = "30") int limit) {
        return reviewRepository.findByUser(userId(authentication), safeLimit(limit));
    }

    @GetMapping("/bookmarks")
    public List<CommunityRepository.PostSummary> bookmarks(Authentication authentication,
            @RequestParam(defaultValue = "30") int limit) {
        return communityRepository.findBookmarkedPosts(userId(authentication), safeLimit(limit));
    }

    public record FavoriteStatus(boolean favorite, int count, int max) {
    }

    @GetMapping("/favorites")
    public List<PlayerSummary> favorites(Authentication authentication) {
        return playerRepository.findSummariesByCids(favoritePlayerRepository.findCids(userId(authentication)));
    }

    @GetMapping("/favorites/{cid}")
    public FavoriteStatus favoriteStatus(Authentication authentication, @PathVariable long cid) {
        long userId = userId(authentication);
        return new FavoriteStatus(favoritePlayerRepository.exists(userId, cid),
                favoritePlayerRepository.count(userId), FavoritePlayerRepository.MAX_FAVORITES);
    }

    @PostMapping("/favorites/{cid}")
    public FavoriteStatus toggleFavorite(Authentication authentication, @PathVariable long cid) {
        if (!playerRepository.existsActiveCard(cid)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "선수 카드를 찾을 수 없습니다.");
        }
        var result = favoritePlayerRepository.toggle(userId(authentication), cid);
        if (result.status() == FavoritePlayerRepository.ToggleStatus.LIMIT_REACHED) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "관심 선수는 최대 30명까지 저장할 수 있습니다.");
        }
        return new FavoriteStatus(result.favorite(), result.count(), FavoritePlayerRepository.MAX_FAVORITES);
    }

    @PutMapping("/favorites/{cid}")
    public FavoriteStatus addFavorite(Authentication authentication, @PathVariable long cid) {
        if (!playerRepository.existsActiveCard(cid)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "선수 카드를 찾을 수 없습니다.");
        }
        var result = favoritePlayerRepository.add(userId(authentication), cid);
        if (result.status() == FavoritePlayerRepository.ToggleStatus.LIMIT_REACHED) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "관심 선수는 최대 30명까지 저장할 수 있습니다.");
        }
        return new FavoriteStatus(true, result.count(), FavoritePlayerRepository.MAX_FAVORITES);
    }

    @DeleteMapping("/favorites/{cid}")
    public FavoriteStatus removeFavorite(Authentication authentication, @PathVariable long cid) {
        var result = favoritePlayerRepository.remove(userId(authentication), cid);
        return new FavoriteStatus(false, result.count(), FavoritePlayerRepository.MAX_FAVORITES);
    }

    private int safeLimit(int limit) {
        return Math.min(Math.max(limit, 1), 50);
    }

    private long userId(Authentication authentication) {
        return (Long) authentication.getPrincipal();
    }

    private ProfileResponse response(AuthRepository.User user, ProfileRepository.Activity activity, boolean admin) {
        Instant now = Instant.now();
        Instant changedAt = user.displayNameChangedAt();
        Instant nextChangeAt = changedAt == null ? null : changedAt.plus(NICKNAME_CHANGE_INTERVAL);
        boolean available = !user.nicknameInitialized() || nextChangeAt == null || !nextChangeAt.isAfter(now);
        return new ProfileResponse(user.id(), user.email(), user.displayName(), admin, activity.level(),
                activity.experience(), activity.levelExperience(), UserLevelSql.EXPERIENCE_PER_LEVEL,
                activity.postCount(), activity.commentCount(), activity.reviewCount(), activity.receivedLikes(),
                !user.nicknameInitialized(), available, changedAt, available ? null : nextChangeAt);
    }
}
