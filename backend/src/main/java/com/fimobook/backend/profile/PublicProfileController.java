package com.fimobook.backend.profile;

import com.fimobook.backend.auth.AuthRepository;
import com.fimobook.backend.community.CommunityRepository;
import com.fimobook.backend.review.ReviewRepository;
import com.fimobook.backend.squad.SquadRepository;

import java.util.List;

import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/profiles")
public class PublicProfileController {

    public record PublicProfileResponse(long userId, String displayName, int level, long postCount,
            long commentCount, long reviewCount, long receivedLikes,
            List<CommunityRepository.PostSummary> posts,
            List<ReviewRepository.RecentReview> reviews,
            List<SquadRepository.SavedSquad> squads) {
    }

    private final AuthRepository authRepository;
    private final CommunityRepository communityRepository;
    private final ProfileRepository profileRepository;
    private final ReviewRepository reviewRepository;
    private final SquadRepository squadRepository;

    public PublicProfileController(AuthRepository authRepository, CommunityRepository communityRepository,
            ProfileRepository profileRepository, ReviewRepository reviewRepository, SquadRepository squadRepository) {
        this.authRepository = authRepository;
        this.communityRepository = communityRepository;
        this.profileRepository = profileRepository;
        this.reviewRepository = reviewRepository;
        this.squadRepository = squadRepository;
    }

    @GetMapping("/{userId}")
    public PublicProfileResponse profile(@PathVariable long userId, org.springframework.security.core.Authentication authentication) {
        if (authentication != null && authentication.getPrincipal() instanceof Long viewer
                && communityRepository.isBlocked(viewer, userId)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "사용자를 찾을 수 없습니다.");
        }
        var user = authRepository.findById(userId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "사용자를 찾을 수 없습니다."));
        var activity = profileRepository.findActivity(userId);
        return new PublicProfileResponse(user.id(), user.displayName(), activity.level(), activity.postCount(),
                activity.commentCount(), activity.reviewCount(), activity.receivedLikes(),
                communityRepository.findPostsByUser(userId, 30), reviewRepository.findByUser(userId, 30),
                squadRepository.findPublicByUser(userId));
    }

}
