package com.fimobook.backend.auth;

import com.fimobook.backend.community.CommunityContentPolicy;

import java.util.Arrays;
import java.util.EnumMap;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

import org.springframework.beans.factory.annotation.Value;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.MediaType;
import org.springframework.security.oauth2.core.DelegatingOAuth2TokenValidator;
import org.springframework.security.oauth2.core.OAuth2Error;
import org.springframework.security.oauth2.core.OAuth2TokenValidator;
import org.springframework.security.oauth2.core.OAuth2TokenValidatorResult;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;
import org.springframework.security.oauth2.jwt.JwtValidators;
import org.springframework.stereotype.Service;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestTemplate;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.http.HttpStatus;

import tools.jackson.databind.JsonNode;

@Service
public class SocialAuthService {

    private static final Logger log = LoggerFactory.getLogger(SocialAuthService.class);

    private record ProviderConfig(String issuer, String tokenEndpoint, String jwkSetUri, Set<String> clientIds) {
    }

    private final AuthRepository authRepository;
    private final CommunityContentPolicy contentPolicy;
    private final Map<AuthRepository.SocialProvider, ProviderConfig> configs;
    private final Map<AuthRepository.SocialProvider, JwtDecoder> decoders = new EnumMap<>(AuthRepository.SocialProvider.class);
    private final RestClient restClient;
    private final RestTemplate jwkClient;
    private final String googleClientSecret;

    public SocialAuthService(AuthRepository authRepository, CommunityContentPolicy contentPolicy,
            @Value("${fimo.auth.google-client-ids:}") String googleClientIds,
            @Value("${fimo.auth.apple-client-ids:}") String appleClientIds,
            @Value("${fimo.auth.google-client-secret:}") String googleClientSecret) {
        this.authRepository = authRepository;
        this.contentPolicy = contentPolicy;
        this.googleClientSecret = googleClientSecret == null ? "" : googleClientSecret.trim();
        SimpleClientHttpRequestFactory requestFactory = new SimpleClientHttpRequestFactory();
        requestFactory.setConnectTimeout(java.time.Duration.ofSeconds(5));
        requestFactory.setReadTimeout(java.time.Duration.ofSeconds(10));
        this.restClient = RestClient.builder().requestFactory(requestFactory).build();
        this.jwkClient = new RestTemplate(requestFactory);
        configs = Map.of(
                AuthRepository.SocialProvider.GOOGLE,
                new ProviderConfig("https://accounts.google.com", "https://oauth2.googleapis.com/token",
                        "https://www.googleapis.com/oauth2/v3/certs", splitIds(googleClientIds)),
                AuthRepository.SocialProvider.APPLE,
                new ProviderConfig("https://appleid.apple.com", null,
                        "https://appleid.apple.com/auth/keys", splitIds(appleClientIds)));
    }

    public AuthRepository.User authenticateIdToken(AuthRepository.SocialProvider provider, String idToken,
            String requestedDisplayName, String expectedNonce) {
        if (idToken == null || idToken.isBlank()) throw unauthorized("로그인 토큰이 없습니다.");
        Jwt jwt = decode(provider, idToken);
        return resolveUser(provider, jwt, requestedDisplayName);
    }

    public AuthRepository.User authenticateCode(AuthRepository.SocialProvider provider, String code,
            String clientId, String redirectUri, String codeVerifier, String requestedDisplayName) {
        if (provider == AuthRepository.SocialProvider.APPLE) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Apple 로그인은 ID Token 방식으로 요청해주세요.");
        }
        ProviderConfig config = configured(provider);
        if (!config.clientIds().contains(clientId)) throw unauthorized("등록되지 않은 로그인 앱입니다.");
        // This endpoint is used by the browser's confidential web OAuth client.
        // Native Google sign-in uses authenticateIdToken and never needs this secret.
        if (googleClientSecret.isBlank()) {
            log.warn("Google web authorization-code login is not configured");
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "웹 로그인이 아직 설정되지 않았습니다.");
        }
        if (code == null || code.isBlank() || redirectUri == null || redirectUri.isBlank()
                || codeVerifier == null || codeVerifier.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "로그인 요청 정보가 올바르지 않습니다.");
        }
        var form = new LinkedMultiValueMap<String, String>();
        form.add("grant_type", "authorization_code");
        form.add("client_id", clientId);
        form.add("client_secret", googleClientSecret);
        form.add("redirect_uri", redirectUri);
        form.add("code", code);
        form.add("code_verifier", codeVerifier);
        try {
            JsonNode tokenResponse = restClient.post().uri(config.tokenEndpoint())
                    .contentType(MediaType.APPLICATION_FORM_URLENCODED).body(form)
                    .retrieve().body(JsonNode.class);
            String idToken = tokenResponse == null ? "" : tokenResponse.path("id_token").asString("");
            if (idToken.isBlank()) throw unauthorized("로그인 공급자가 ID Token을 반환하지 않았습니다.");
            return resolveUser(provider, decode(provider, idToken), requestedDisplayName);
        } catch (ResponseStatusException exception) {
            throw exception;
        } catch (Exception exception) {
            throw unauthorized("소셜 로그인 확인에 실패했습니다.");
        }
    }

    private AuthRepository.User resolveUser(AuthRepository.SocialProvider provider, Jwt jwt, String requestedDisplayName) {
        String subject = jwt.getSubject();
        if (subject == null || subject.isBlank()) throw unauthorized("로그인 사용자 식별값이 없습니다.");
        String provisionalName = "엪모유저" + subject.substring(Math.max(0, subject.length() - 6));
        String displayName = normalizeDisplayName(requestedDisplayName);
        if (displayName == null) displayName = normalizeDisplayName(claim(jwt, "nickname"));
        if (displayName == null) displayName = normalizeDisplayName(claim(jwt, "name"));
        if (displayName == null) displayName = provisionalName;
        try {
            contentPolicy.validateNickname(displayName);
        } catch (ResponseStatusException ignored) {
            // New accounts must choose a final nickname; never expose an unsafe provider name meanwhile.
            displayName = provisionalName;
        }
        // Provider email is not needed for account identity or any app feature.
        // Keep the account keyed only by provider + subject to minimize stored personal data.
        return authRepository.findOrCreateSocial(provider, subject, null, displayName);
    }

    private Jwt decode(AuthRepository.SocialProvider provider, String idToken) {
        try {
            return decoder(provider).decode(idToken);
        } catch (ResponseStatusException exception) {
            throw exception;
        } catch (Exception exception) {
            log.warn("Social ID token verification failed: provider={}, reason={}", provider,
                    exception.getClass().getSimpleName());
            throw unauthorized("유효하지 않거나 만료된 로그인입니다.");
        }
    }

    private synchronized JwtDecoder decoder(AuthRepository.SocialProvider provider) {
        JwtDecoder existing = decoders.get(provider);
        if (existing != null) return existing;
        ProviderConfig config = configured(provider);
        // Fixed provider JWKS endpoints avoid network discovery while holding the
        // decoder initialization lock. Key retrieval has explicit bounded timeouts.
        var decoder = NimbusJwtDecoder.withJwkSetUri(config.jwkSetUri()).restOperations(jwkClient).build();
        OAuth2TokenValidator<Jwt> audience = jwt -> jwt.getAudience().stream().anyMatch(config.clientIds()::contains)
                ? OAuth2TokenValidatorResult.success()
                : OAuth2TokenValidatorResult.failure(new OAuth2Error("invalid_token", "로그인 대상 앱이 일치하지 않습니다.", null));
        decoder.setJwtValidator(new DelegatingOAuth2TokenValidator<>(
                JwtValidators.createDefaultWithIssuer(config.issuer()), audience));
        decoders.put(provider, decoder);
        return decoder;
    }

    private ProviderConfig configured(AuthRepository.SocialProvider provider) {
        ProviderConfig config = configs.get(provider);
        if (config == null || config.clientIds().isEmpty()) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, provider.name() + " 로그인이 아직 설정되지 않았습니다.");
        }
        return config;
    }

    private Set<String> splitIds(String value) {
        if (value == null || value.isBlank()) return Set.of();
        return Arrays.stream(value.split(",")).map(String::trim).filter(item -> !item.isEmpty()).collect(Collectors.toUnmodifiableSet());
    }

    private String claim(Jwt jwt, String name) {
        Object value = jwt.getClaims().get(name);
        return value instanceof String string && !string.isBlank() ? string.trim() : null;
    }

    private String normalizeDisplayName(String value) {
        if (value == null) return null;
        String normalized = value.trim().replaceAll("\\s+", " ");
        return normalized.length() >= 2 && normalized.length() <= 50 ? normalized : null;
    }

    private ResponseStatusException unauthorized(String message) {
        return new ResponseStatusException(HttpStatus.UNAUTHORIZED, message);
    }
}
