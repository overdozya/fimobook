package com.fimobook.backend.community;

import com.fimobook.backend.auth.AuthRepository;
import com.fimobook.backend.player.PlayerRepository;
import com.fimobook.backend.squad.SquadController;
import com.fimobook.backend.squad.SquadRepository;

import java.util.List;
import java.util.Set;

import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import tools.jackson.databind.JsonNode;

@RestController
@RequestMapping("/api/community")
public class CommunityController {

    public record PollOptionRequest(String label, Long cid) {
    }

    public record PollRequest(List<PollOptionRequest> options) {
        public List<PollOptionRequest> normalizedOptions() {
            return options == null ? List.of() : options;
        }
    }

    public record PostRequest(String category, String title, String content, String formationId,
            List<SquadController.SquadSlotRequest> squad, PollRequest poll) {
        public List<SquadController.SquadSlotRequest> normalizedSquad() {
            return squad == null ? List.of() : squad;
        }

        public List<PollOptionRequest> normalizedPollOptions() {
            return poll == null ? List.of() : poll.normalizedOptions();
        }
    }

    public record CommentRequest(String content) {
    }

    public record ReportRequest(String reason, String details) {
    }

    public record PollOptionResponse(long id, int optionOrder, String label, Long cid, int votes, JsonNode player) {
    }

    public record PollResponse(long postId, int totalVotes, Long selectedOptionId, List<PollOptionResponse> options) {
    }

    public record PostResponse(CommunityRepository.PostDetail post,
            List<SquadRepository.SquadPlayer> squad, PollResponse poll) {
    }

    public record FeaturedPollResponse(long postId, String category, String title, int likes, int totalVotes,
            List<PollOptionResponse> options) {
    }

    private static final Set<String> CATEGORIES = Set.of("FREE", "QUESTION");
    private static final Set<String> REPORT_REASONS = Set.of(
            "ABUSE", "HATE", "THREAT_PRIVACY", "SPAM", "ILLEGAL", "OTHER");
    private static final Set<String> SLOT_IDS = Set.of("gk", "lb", "cb1", "cb2", "rb", "cm1", "cdm", "cm2", "lw", "st", "rw");
    private final CommunityRepository repository;
    private final SquadRepository squadRepository;
    private final PlayerRepository playerRepository;
    private final AuthRepository authRepository;
    private final CommunityContentPolicy contentPolicy;
    private final CommunityPolicyService communityPolicyService;

    public CommunityController(CommunityRepository repository, SquadRepository squadRepository,
            PlayerRepository playerRepository, AuthRepository authRepository,
            CommunityContentPolicy contentPolicy, CommunityPolicyService communityPolicyService) {
        this.repository = repository;
        this.squadRepository = squadRepository;
        this.playerRepository = playerRepository;
        this.authRepository = authRepository;
        this.contentPolicy = contentPolicy;
        this.communityPolicyService = communityPolicyService;
    }

    @GetMapping("/posts")
    public List<CommunityRepository.PostSummary> list(
            @RequestParam(required = false) String category,
            @RequestParam(defaultValue = "latest") String sort,
            @RequestParam(required = false) String q,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size,
            Authentication authentication) {
        String normalizedCategory = category == null || category.equals("ALL") ? null : category.toUpperCase();
        if (normalizedCategory != null && !CATEGORIES.contains(normalizedCategory)) throw badRequest("알 수 없는 게시판입니다.");
        if (!Set.of("latest", "daily", "popular", "weekly").contains(sort)) throw badRequest("알 수 없는 정렬 방식입니다.");
        String keyword = q == null ? null : q.trim();
        if (keyword != null && keyword.length() > 50) throw badRequest("검색어는 50자 이내로 입력해주세요.");
        if (keyword != null && keyword.isEmpty()) keyword = null;
        if (page < 0 || page > 10000) throw badRequest("페이지 범위가 올바르지 않습니다.");
        int safeSize = Math.min(Math.max(size, 1), 50);
        return repository.findPosts(normalizedCategory, sort, safeSize, Math.max(page, 0) * safeSize,
                optionalUserId(authentication), keyword);
    }

    @GetMapping("/posts/{id}")
    public PostResponse detail(@PathVariable long id, Authentication authentication) {
        var post = repository.findById(id).orElseThrow(() -> notFound("게시글을 찾을 수 없습니다."));
        Long viewerUserId = optionalUserId(authentication);
        boolean privilegedViewer = viewerUserId != null
                && (viewerUserId == post.userId() || authRepository.isAdmin(viewerUserId));
        if (!privilegedViewer && !repository.isPostPubliclyVisible(id)) {
            throw notFound("게시글을 찾을 수 없습니다.");
        }
        if (viewerUserId != null && repository.isBlocked(viewerUserId, post.userId())) {
            throw notFound("게시글을 찾을 수 없습니다.");
        }
        repository.incrementViews(id);
        return response(repository.findById(id).orElseThrow(), viewerUserId);
    }

    @PostMapping("/posts")
    public PostResponse create(@RequestBody PostRequest request, Authentication authentication) {
        validatePost(request);
        long userId = userId(authentication);
        communityPolicyService.requireAccepted(userId);
        String title = contentPolicy.sanitize(request.title().trim());
        String content = contentPolicy.sanitize(request.content().trim());
        List<PollOptionRequest> pollOptions = request.normalizedPollOptions().stream()
                .map(option -> new PollOptionRequest(contentPolicy.sanitize(option.label().trim()), option.cid()))
                .toList();
        long id = repository.createPost(userId, request.category().toUpperCase(),
                title, content, request.formationId(), request.normalizedSquad(), pollOptions);
        return response(repository.findById(id).orElseThrow(), userId);
    }

    @DeleteMapping("/posts/{id}")
    public void delete(@PathVariable long id, Authentication authentication) {
        var post = repository.findById(id).orElseThrow(() -> notFound("게시글을 찾을 수 없습니다."));
        if (post.userId() != userId(authentication)) throw new ResponseStatusException(HttpStatus.FORBIDDEN, "본인의 글만 삭제할 수 있습니다.");
        repository.delete(id);
    }

    @GetMapping("/posts/{id}/comments")
    public List<CommunityRepository.Comment> comments(@PathVariable long id, Authentication authentication) {
        requireReadablePost(id, authentication);
        return repository.findComments(id, optionalUserId(authentication));
    }

    @PostMapping("/posts/{id}/comments")
    public CommunityRepository.Comment comment(@PathVariable long id, @RequestBody CommentRequest request,
            Authentication authentication) {
        requireReadablePost(id, authentication);
        if (!repository.isPostPubliclyVisible(id)) throw notFound("게시글을 찾을 수 없습니다.");
        String content = request.content() == null ? "" : request.content().trim();
        if (content.isEmpty() || content.length() > 500) throw badRequest("댓글은 1자 이상 500자 이내로 입력해주세요.");
        long userId = userId(authentication);
        communityPolicyService.requireAccepted(userId);
        return repository.createComment(id, userId, contentPolicy.sanitize(content));
    }

    @DeleteMapping("/comments/{id}")
    @org.springframework.web.bind.annotation.ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteComment(@PathVariable long id, Authentication authentication) {
        long authorId = repository.findCommentUserId(id).orElseThrow(() -> notFound("댓글을 찾을 수 없습니다."));
        if (authorId != userId(authentication)) throw new ResponseStatusException(HttpStatus.FORBIDDEN, "본인의 댓글만 삭제할 수 있습니다.");
        repository.deleteComment(id);
    }

    @PostMapping("/comments/{id}/report")
    public CommunityRepository.ReportStatus reportComment(@PathVariable long id, @RequestBody ReportRequest request,
            Authentication authentication) {
        long authorUserId = repository.findCommentUserId(id)
                .orElseThrow(() -> notFound("댓글을 찾을 수 없습니다."));
        long reporterUserId = userId(authentication);
        if (authorUserId == reporterUserId) throw badRequest("본인의 댓글은 신고할 수 없습니다.");
        return repository.reportComment(id, reporterUserId, reportReason(request), request.details());
    }

    @PostMapping("/posts/{id}/report")
    public CommunityRepository.ReportStatus reportPost(@PathVariable long id, @RequestBody ReportRequest request,
            Authentication authentication) {
        var post = repository.findById(id).orElseThrow(() -> notFound("게시글을 찾을 수 없습니다."));
        long reporterUserId = userId(authentication);
        if (post.userId() == reporterUserId) throw badRequest("본인의 게시글은 신고할 수 없습니다.");
        return repository.reportPost(id, reporterUserId, reportReason(request), request.details());
    }

    @PostMapping("/users/{reportedUserId}/report")
    public CommunityRepository.ReportStatus reportUser(@PathVariable long reportedUserId,
            @RequestBody ReportRequest request, Authentication authentication) {
        long reporterUserId = userId(authentication);
        validateOtherUser(reportedUserId, reporterUserId);
        return repository.reportUser(reportedUserId, reporterUserId, reportReason(request), request.details());
    }

    @PostMapping("/users/{blockedUserId}/block")
    public CommunityRepository.BlockStatus blockUser(@PathVariable long blockedUserId,
            Authentication authentication) {
        long blockerUserId = userId(authentication);
        validateOtherUser(blockedUserId, blockerUserId);
        return repository.blockUser(blockerUserId, blockedUserId);
    }

    @GetMapping("/users/blocked")
    public List<CommunityRepository.BlockedUser> blockedUsers(Authentication authentication) {
        return repository.findBlockedUsers(userId(authentication));
    }

    @DeleteMapping("/users/{blockedUserId}/block")
    public CommunityRepository.BlockStatus unblockUser(@PathVariable long blockedUserId,
            Authentication authentication) {
        long blockerUserId = userId(authentication);
        validateOtherUser(blockedUserId, blockerUserId);
        return repository.unblockUser(blockerUserId, blockedUserId);
    }

    @PostMapping("/posts/{id}/like")
    public CommunityRepository.PostDetail like(@PathVariable long id, Authentication authentication) {
        requireReadablePost(id, authentication);
        return repository.toggleLike(id, userId(authentication));
    }

    @GetMapping("/posts/{id}/bookmark")
    public CommunityRepository.BookmarkStatus bookmarkStatus(@PathVariable long id, Authentication authentication) {
        requireReadablePost(id, authentication);
        return repository.bookmarkStatus(id, optionalUserId(authentication));
    }

    @PostMapping("/posts/{id}/bookmark")
    public CommunityRepository.BookmarkStatus bookmark(@PathVariable long id, Authentication authentication) {
        requireReadablePost(id, authentication);
        return repository.toggleBookmark(id, userId(authentication));
    }

    @PostMapping("/posts/{id}/poll/{optionId}")
    public PollResponse vote(@PathVariable long id, @PathVariable long optionId, Authentication authentication) {
        requireReadablePost(id, authentication);
        return toPoll(repository.vote(id, optionId, userId(authentication)));
    }

    @GetMapping("/polls/featured")
    public List<FeaturedPollResponse> featuredPolls(@RequestParam(defaultValue = "3") int limit,
            Authentication authentication) {
        return latestPolls(limit, authentication);
    }

    @GetMapping("/polls/latest")
    public List<FeaturedPollResponse> latestPolls(@RequestParam(defaultValue = "3") int limit,
            Authentication authentication) {
        Long viewerUserId = optionalUserId(authentication);
        return repository.findLatestPolls(Math.min(Math.max(limit, 1), 10), viewerUserId).stream()
                .map(featured -> {
                    var poll = repository.findPoll(featured.postId(), viewerUserId).orElseThrow();
                    return new FeaturedPollResponse(featured.postId(), featured.category(), featured.title(), featured.likes(),
                            featured.totalVotes(), toPoll(poll).options());
                }).toList();
    }

    private void validatePost(PostRequest request) {
        String category = request.category() == null ? "" : request.category().toUpperCase();
        String title = request.title() == null ? "" : request.title().trim();
        String content = request.content() == null ? "" : request.content().trim();
        if (!CATEGORIES.contains(category)) throw badRequest("게시판을 선택해주세요.");
        if (title.isEmpty() || title.length() > 100) throw badRequest("제목은 1자 이상 100자 이내로 입력해주세요.");
        if (content.isEmpty() || content.length() > 5000) throw badRequest("내용은 1자 이상 5000자 이내로 입력해주세요.");
        var squad = request.normalizedSquad();
        if (squad.size() > 11 || squad.stream().anyMatch(java.util.Objects::isNull) || squad.stream().map(SquadController.SquadSlotRequest::slotId).distinct().count() != squad.size()
                || squad.stream().anyMatch(slot -> slot.slotId() == null || !SLOT_IDS.contains(slot.slotId()))) {
            throw badRequest("공유 스쿼드 슬롯이 올바르지 않습니다.");
        }
        if (!squad.isEmpty() && (request.formationId() == null || request.formationId().isBlank() || request.formationId().length() > 50)) {
            throw badRequest("공유 스쿼드 포메이션이 올바르지 않습니다.");
        }
        if (squad.stream().anyMatch(slot -> slot.normalizedEvolutionLevel() < 0 || slot.normalizedEvolutionLevel() > 15
                || slot.normalizedSkillLevels().size() > 6
                || slot.normalizedSkillLevels().values().stream().anyMatch(value -> value == null || value < 0 || value > 15)
                || slot.normalizedSkillLevels().values().stream().mapToInt(Integer::intValue).sum() > slot.normalizedEvolutionLevel()
                || slot.normalizedPlayStyles().size() > 12)) {
            throw badRequest("공유 스쿼드의 진화 또는 스킬 설정이 올바르지 않습니다.");
        }
        var pollOptions = request.normalizedPollOptions();
        if (!pollOptions.isEmpty()) {
            if (pollOptions.size() != 2
                    || pollOptions.stream().anyMatch(option -> option == null || option.cid() == null
                            || option.label() == null || option.label().trim().isEmpty() || option.label().trim().length() > 100)
                    || pollOptions.stream().map(PollOptionRequest::cid).distinct().count() != 2) {
                throw badRequest("투표할 서로 다른 선수 두 명을 선택해주세요.");
            }
            if (pollOptions.stream().anyMatch(option -> playerRepository.findByCid(option.cid()).isEmpty())) {
                throw badRequest("투표 선수를 찾을 수 없습니다.");
            }
        }
    }

    private PostResponse response(CommunityRepository.PostDetail post, Long userId) {
        return new PostResponse(post, post.hasSquad() ? squadRepository.findSharedPost(post.id()) : List.of(),
                repository.findPoll(post.id(), userId).map(this::toPoll).orElse(null));
    }

    private String reportReason(ReportRequest request) {
        String reason = request == null || request.reason() == null ? "" : request.reason().trim().toUpperCase();
        if (!REPORT_REASONS.contains(reason)) throw badRequest("신고 사유가 올바르지 않습니다.");
        return reason;
    }

    private CommunityRepository.PostDetail requireReadablePost(long id, Authentication authentication) {
        var post = repository.findById(id).orElseThrow(() -> notFound("게시글을 찾을 수 없습니다."));
        Long viewer = optionalUserId(authentication);
        boolean privileged = viewer != null && (viewer == post.userId() || authRepository.isAdmin(viewer));
        if (!privileged && !repository.isPostPubliclyVisible(id)) throw notFound("게시글을 찾을 수 없습니다.");
        if (viewer != null && repository.isBlocked(viewer, post.userId())) throw notFound("게시글을 찾을 수 없습니다.");
        return post;
    }

    private void validateOtherUser(long targetUserId, long currentUserId) {
        if (targetUserId == currentUserId) throw badRequest("본인에게는 사용할 수 없는 기능입니다.");
        if (authRepository.findById(targetUserId).isEmpty()) throw notFound("사용자를 찾을 수 없습니다.");
    }

    private PollResponse toPoll(CommunityRepository.Poll poll) {
        return new PollResponse(poll.postId(), poll.totalVotes(), poll.selectedOptionId(), poll.options().stream()
                .map(option -> new PollOptionResponse(option.id(), option.optionOrder(), option.label(), option.cid(),
                        option.votes(), option.cid() == null ? null : playerRepository.findByCid(option.cid()).orElse(null)))
                .toList());
    }

    private long userId(Authentication authentication) {
        return (Long) authentication.getPrincipal();
    }

    private Long optionalUserId(Authentication authentication) {
        return authentication != null && authentication.getPrincipal() instanceof Long id ? id : null;
    }

    private ResponseStatusException badRequest(String message) {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, message);
    }

    private ResponseStatusException notFound(String message) {
        return new ResponseStatusException(HttpStatus.NOT_FOUND, message);
    }
}
