package com.fimobook.backend.community;

import com.fimobook.backend.auth.AuthRepository;
import com.fimobook.backend.support.PublicServiceRequestRepository;

import java.util.List;
import java.util.Set;

import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/admin/moderation")
public class ModerationController {

    public record DecisionRequest(String decision) {
    }

    public record PublicRequestDecision(String expectedStatus, String status, String resolutionNote,
            Boolean accountDeletionConfirmed) { }

    private static final Set<String> TYPES = Set.of("POST", "COMMENT", "REVIEW", "USER");
    private static final Set<String> DECISIONS = Set.of("REMOVE", "KEEP");
    private final AuthRepository authRepository;
    private final ModerationRepository repository;
    private final PublicServiceRequestRepository publicRequests;

    public ModerationController(AuthRepository authRepository, ModerationRepository repository,
            PublicServiceRequestRepository publicRequests) {
        this.authRepository = authRepository;
        this.repository = repository;
        this.publicRequests = publicRequests;
    }

    @GetMapping("/public-requests")
    public List<PublicServiceRequestRepository.AdminRequest> publicRequests(
            @RequestParam(defaultValue = "100") int limit, Authentication authentication) {
        requireAdmin(authentication);
        return publicRequests.listOpen(Math.min(Math.max(limit, 1), 200));
    }

    @PutMapping("/public-requests/{requestId}")
    public PublicServiceRequestRepository.AdminRequest updatePublicRequest(@PathVariable String requestId,
            @RequestBody PublicRequestDecision request, Authentication authentication) {
        long moderator = requireAdmin(authentication);
        return publicRequests.update(requestId, request.expectedStatus(), request.status(), request.resolutionNote(),
                Boolean.TRUE.equals(request.accountDeletionConfirmed()), moderator);
    }

    @GetMapping
    public List<ModerationRepository.Item> pending(
            @RequestParam(defaultValue = "100") int limit, Authentication authentication) {
        requireAdmin(authentication);
        return repository.pending(Math.min(Math.max(limit, 1), 200));
    }

    @PostMapping("/{type}/{targetId}")
    public void decide(@PathVariable String type, @PathVariable long targetId,
            @RequestBody DecisionRequest request, Authentication authentication) {
        long moderatorUserId = requireAdmin(authentication);
        String normalizedType = type.toUpperCase();
        String decision = request == null || request.decision() == null ? "" : request.decision().toUpperCase();
        if (!TYPES.contains(normalizedType) || !DECISIONS.contains(decision)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "신고 처리 요청이 올바르지 않습니다.");
        }
        repository.decide(normalizedType, targetId, decision, moderatorUserId);
    }

    private long requireAdmin(Authentication authentication) {
        if (authentication == null || !(authentication.getPrincipal() instanceof Long userId)
                || !authRepository.isAdmin(userId)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "관리자만 접근할 수 있습니다.");
        }
        return userId;
    }
}
