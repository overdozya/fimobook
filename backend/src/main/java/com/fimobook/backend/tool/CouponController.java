package com.fimobook.backend.tool;

import com.fimobook.backend.auth.AuthRepository;

import java.time.LocalDateTime;
import java.util.List;

import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/coupons")
public class CouponController {

    public record CreateCouponRequest(String title, String code, String description,
            LocalDateTime expiresAt) {
    }

    private final AuthRepository authRepository;
    private final CouponRepository couponRepository;

    public CouponController(AuthRepository authRepository, CouponRepository couponRepository) {
        this.authRepository = authRepository;
        this.couponRepository = couponRepository;
    }

    @GetMapping
    public List<CouponRepository.Coupon> coupons(@RequestParam(defaultValue = "20") int limit) {
        return couponRepository.findActive(Math.min(Math.max(limit, 1), 50));
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public CouponRepository.Coupon create(Authentication authentication,
            @RequestBody CreateCouponRequest request) {
        long userId = requireAdmin(authentication);
        String title = required(request.title(), "쿠폰 제목", 100);
        String code = required(request.code(), "쿠폰 코드", 100).toUpperCase();
        String description = optional(request.description(), 255);
        return couponRepository.create(title, code, description, request.expiresAt(), userId);
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deactivate(Authentication authentication, @PathVariable long id) {
        requireAdmin(authentication);
        couponRepository.deactivate(id);
    }

    private long requireAdmin(Authentication authentication) {
        if (authentication == null || !(authentication.getPrincipal() instanceof Long userId)
                || !authRepository.isAdmin(userId)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "관리자만 쿠폰을 관리할 수 있습니다.");
        }
        return userId;
    }

    private String required(String value, String label, int maxLength) {
        String trimmed = value == null ? "" : value.trim();
        if (trimmed.isEmpty() || trimmed.length() > maxLength) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    label + "은 1자 이상 " + maxLength + "자 이하여야 합니다.");
        }
        return trimmed;
    }

    private String optional(String value, int maxLength) {
        if (value == null || value.isBlank()) return null;
        String trimmed = value.trim();
        if (trimmed.length() > maxLength) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "쿠폰 설명은 " + maxLength + "자 이하여야 합니다.");
        }
        return trimmed;
    }
}
