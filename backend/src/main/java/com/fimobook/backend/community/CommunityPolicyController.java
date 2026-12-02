package com.fimobook.backend.community;

import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/community/policy")
public class CommunityPolicyController {

    public record PolicyStatus(String version, boolean accepted) {
    }

    private final CommunityPolicyService policyService;

    public CommunityPolicyController(CommunityPolicyService policyService) {
        this.policyService = policyService;
    }

    @GetMapping
    public PolicyStatus status(Authentication authentication) {
        return new PolicyStatus(CommunityPolicyService.CURRENT_VERSION,
                policyService.accepted(userId(authentication)));
    }

    @PostMapping("/accept")
    public PolicyStatus accept(Authentication authentication) {
        long userId = userId(authentication);
        policyService.accept(userId);
        return new PolicyStatus(CommunityPolicyService.CURRENT_VERSION, true);
    }

    private long userId(Authentication authentication) {
        return (Long) authentication.getPrincipal();
    }
}
