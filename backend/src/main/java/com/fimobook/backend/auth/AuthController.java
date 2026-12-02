package com.fimobook.backend.auth;

import org.springframework.http.HttpStatus;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/auth")
public class AuthController {

    public record AuthResponse(String token, String refreshToken, long userId, String email, String displayName,
            boolean nicknameChangeRequired) {
    }

    public record SocialTokenRequest(String provider, String idToken, String displayName, String nonce) {
    }

    public record SocialCodeRequest(String provider, String code, String clientId, String redirectUri,
            String codeVerifier, String displayName) {
    }

    public record RefreshRequest(String refreshToken) {
    }

    public record LegacyLoginRequest(String email, String password) {
    }

    private final AuthRepository repository;
    private final JwtService jwtService;
    private final RefreshTokenService refreshTokenService;
    private final SocialAuthService socialAuthService;
    private final PasswordEncoder passwordEncoder;

    @Value("${fimo.auth.legacy-login-enabled:false}")
    private boolean legacyLoginEnabled;

    public AuthController(AuthRepository repository, JwtService jwtService,
            RefreshTokenService refreshTokenService, SocialAuthService socialAuthService,
            PasswordEncoder passwordEncoder) {
        this.repository = repository;
        this.jwtService = jwtService;
        this.refreshTokenService = refreshTokenService;
        this.socialAuthService = socialAuthService;
        this.passwordEncoder = passwordEncoder;
    }

    @PostMapping("/legacy/login")
    public AuthResponse legacyLogin(@RequestBody LegacyLoginRequest request) {
        if (!legacyLoginEnabled) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "지원하지 않는 로그인 방식입니다.");
        }
        String email = request.email() == null ? "" : request.email().trim();
        String password = request.password() == null ? "" : request.password();
        if (email.isBlank() || password.isBlank()) throw invalidLegacyLogin();
        var user = repository.findByEmail(email).orElseThrow(this::invalidLegacyLogin);
        if (user.passwordHash() == null || !user.passwordHash().startsWith("$2")
                || !passwordEncoder.matches(password, user.passwordHash())) {
            throw invalidLegacyLogin();
        }
        return response(user);
    }

    @PostMapping("/social/token")
    public AuthResponse socialToken(@RequestBody SocialTokenRequest request) {
        return response(socialAuthService.authenticateIdToken(provider(request.provider()), request.idToken(),
                request.displayName(), request.nonce()));
    }

    @PostMapping("/social/code")
    public AuthResponse socialCode(@RequestBody SocialCodeRequest request) {
        return response(socialAuthService.authenticateCode(provider(request.provider()), request.code(),
                request.clientId(), request.redirectUri(), request.codeVerifier(), request.displayName()));
    }

    @GetMapping("/me")
    public AuthResponse me(Authentication authentication) {
        var user = repository.findById(userId(authentication))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "사용자를 찾을 수 없습니다."));
        return new AuthResponse(null, null, user.id(), user.email(), user.displayName(), !user.nicknameInitialized());
    }

    @PostMapping("/refresh")
    public AuthResponse refresh(@RequestBody RefreshRequest request) {
        var rotation = refreshTokenService.rotate(request.refreshToken());
        var user = repository.findById(rotation.userId())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "사용자를 찾을 수 없습니다."));
        return response(user, rotation.refreshToken());
    }

    @PostMapping("/logout")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void logout(@RequestBody RefreshRequest request) {
        refreshTokenService.revoke(request.refreshToken());
    }

    @DeleteMapping("/me")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteMe(Authentication authentication) {
        repository.delete(userId(authentication));
    }

    private AuthResponse response(AuthRepository.User user) {
        return response(user, refreshTokenService.create(user.id()));
    }

    private AuthResponse response(AuthRepository.User user, String refreshToken) {
        return new AuthResponse(jwtService.create(user.id()), refreshToken,
                user.id(), user.email(), user.displayName(), !user.nicknameInitialized());
    }

    private AuthRepository.SocialProvider provider(String value) {
        try {
            AuthRepository.SocialProvider provider = AuthRepository.SocialProvider.valueOf(
                    value == null ? "" : value.trim().toUpperCase());
            if (provider == AuthRepository.SocialProvider.KAKAO) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "지원하지 않는 로그인 방식입니다.");
            }
            return provider;
        } catch (IllegalArgumentException exception) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "지원하지 않는 로그인 방식입니다.");
        }
    }

    private long userId(Authentication authentication) {
        return (Long) authentication.getPrincipal();
    }

    private ResponseStatusException invalidLegacyLogin() {
        return new ResponseStatusException(HttpStatus.UNAUTHORIZED, "이메일 또는 비밀번호가 올바르지 않습니다.");
    }
}
