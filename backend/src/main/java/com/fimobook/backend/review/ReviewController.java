package com.fimobook.backend.review;

import com.fimobook.backend.community.CommunityContentPolicy;
import com.fimobook.backend.community.CommunityPolicyService;

import java.util.List;

import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.dao.DuplicateKeyException;

@RestController
@RequestMapping("/api")
public class ReviewController {

    public record ReviewRequest(int rating, String content) {
    }

    public record ReportRequest(String reason, String details) {
    }

    private final ReviewRepository repository;
    private final CommunityContentPolicy contentPolicy;
    private final CommunityPolicyService communityPolicyService;

    public ReviewController(ReviewRepository repository, CommunityContentPolicy contentPolicy,
            CommunityPolicyService communityPolicyService) {
        this.repository = repository;
        this.contentPolicy = contentPolicy;
        this.communityPolicyService = communityPolicyService;
    }

    @GetMapping("/players/{cid}/reviews")
    public List<ReviewRepository.Review> list(@PathVariable long cid, Authentication authentication) {
        return repository.findByCid(cid, optionalUserId(authentication));
    }

    @GetMapping("/reviews/recent")
    public List<ReviewRepository.RecentReview> recent(@RequestParam(defaultValue = "6") int limit,
            Authentication authentication) {
        return repository.findRecent(Math.min(Math.max(limit, 1), 20), optionalUserId(authentication));
    }

    @PostMapping("/players/{cid}/reviews")
    public ReviewRepository.Review create(@PathVariable long cid, @RequestBody ReviewRequest request,
            Authentication authentication) {
        validate(request);
        communityPolicyService.requireAccepted(userId(authentication));
        try {
            return repository.create(userId(authentication), cid, request.rating(),
                    contentPolicy.sanitizeReview(request.content().trim()));
        } catch (DuplicateKeyException exception) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "한 카드에는 평가를 하나만 작성할 수 있습니다.");
        }
    }

    @PutMapping("/reviews/{id}")
    public ReviewRepository.Review update(@PathVariable long id, @RequestBody ReviewRequest request,
            Authentication authentication) {
        validate(request);
        requireOwner(id, authentication);
        communityPolicyService.requireAccepted(userId(authentication));
        return repository.update(id, request.rating(), contentPolicy.sanitizeReview(request.content().trim()));
    }

    @DeleteMapping("/reviews/{id}")
    public void delete(@PathVariable long id, Authentication authentication) {
        requireOwner(id, authentication);
        repository.delete(id);
    }

    @PostMapping("/reviews/{id}/{reaction:like|dislike}")
    public ReviewRepository.Review react(@PathVariable long id, @PathVariable String reaction,
            Authentication authentication) {
        repository.findById(id).orElseThrow(() -> notFound("평가를 찾을 수 없습니다."));
        return repository.react(id, userId(authentication), reaction);
    }

    @PostMapping("/reviews/{id}/report")
    public ReviewRepository.ReportStatus report(@PathVariable long id, @RequestBody ReportRequest request,
            Authentication authentication) {
        var review = repository.findById(id).orElseThrow(() -> notFound("평가를 찾을 수 없습니다."));
        long reporterUserId = userId(authentication);
        if (review.userId() == reporterUserId) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "본인의 평가는 신고할 수 없습니다.");
        }
        String reason = request.reason() == null ? "" : request.reason().trim().toUpperCase();
        if (!java.util.Set.of("ABUSE", "HATE", "THREAT_PRIVACY", "SPAM", "ILLEGAL", "OTHER").contains(reason)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "신고 사유를 선택해주세요.");
        }
        return repository.report(id, reporterUserId, reason, request.details());
    }

    private void requireOwner(long id, Authentication authentication) {
        var review = repository.findById(id).orElseThrow(() -> notFound("평가를 찾을 수 없습니다."));
        if (review.userId() != userId(authentication)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "본인의 평가만 변경할 수 있습니다.");
        }
    }

    private void validate(ReviewRequest request) {
        String content = request.content() == null ? "" : request.content().trim();
        if (request.rating() < 1 || request.rating() > 5 || content.isEmpty() || content.length() > 100) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "별점과 100자 이내 평가를 입력해주세요.");
        }
    }

    private long userId(Authentication authentication) {
        return (Long) authentication.getPrincipal();
    }

    private Long optionalUserId(Authentication authentication) {
        return authentication == null ? null : (Long) authentication.getPrincipal();
    }

    private ResponseStatusException notFound(String message) {
        return new ResponseStatusException(HttpStatus.NOT_FOUND, message);
    }
}
