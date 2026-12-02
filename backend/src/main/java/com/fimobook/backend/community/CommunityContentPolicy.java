package com.fimobook.backend.community;

import java.text.Normalizer;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import java.util.regex.Pattern;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

@Service
public class CommunityContentPolicy {

    private record MaskRule(Pattern pattern, String replacement) {
    }

    private static final String SEPARATORS = "[\\p{Z}\\p{P}\\p{S}]*";
    private static final List<MaskRule> MASK_RULES = List.of(
            new MaskRule(Pattern.compile("[시씨]" + SEPARATORS + "발(?!점)", Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE), "**"),
            new MaskRule(Pattern.compile("[ㅅㅆ]" + SEPARATORS + "[ㅂ발]", Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE), "**"),
            new MaskRule(Pattern.compile("병" + SEPARATORS + "(?:1|일|이|i|l|!|ㅣ)*" + SEPARATORS + "신",
                    Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE), "**"),
            new MaskRule(Pattern.compile("개" + SEPARATORS + "새" + SEPARATORS + "끼",
                    Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE), "***"));
    private static final List<Pattern> STRICT_REVIEW_BLOCK_RULES = List.of(
            Pattern.compile("(?:[시씨씌쉬](?:1|이|ㅣ|i|l)?발(?!점)|[ㅅㅆ][ㅂ발]|[시씨]부랄)"),
            Pattern.compile("(?:[병븅](?:1|일|이|ㅣ|i|l)?신|등신|머저리)"),
            Pattern.compile("(?:(?:개)?[새쉐][끼키기]|[ㄱ개]ㅅㄲ)"),
            Pattern.compile("(?:좆|좃|좇|조까|씹)"),
            Pattern.compile("(?:지랄|염병|닥쳐|꺼져|개같|좆같|엿같)"),
            Pattern.compile("(?:(?:개|미친|쌍)[놈년]|썅)"),
            Pattern.compile("(?:(?:니|느)(?:엄마|애미|아빠|애비)|느금마|(?:애미|애비)(?:뒤진|없는))"),
            Pattern.compile("(?:한남충|한녀충|김치녀|맘충|틀딱|짱깨|쪽바리|깜둥이|조센징)"),
            Pattern.compile("(?:죽어|뒤져|뒤지라|죽여버)"),
            Pattern.compile("(?:존나|졸라)"),
            Pattern.compile("(?:fuck(?:ing)?|motherfucker|bitch|cunt)", Pattern.CASE_INSENSITIVE));
    private static final List<Pattern> NICKNAME_ADULT_BLOCK_RULES = List.of(
            Pattern.compile("(?:섹(?:1|i|l)?스|쎅스|섹시|야동|야사|포르노|음란|자위|딸딸이|오나홀)"),
            Pattern.compile("(?:정액|사정|성관계|성교|강간|성폭행|성추행|보(?:1|i|l)?지|자(?:1|i|l)?지)"),
            Pattern.compile("(?:s(?:e|3)x(?:y|ual)?|p(?:o|0)rn(?:o|ography)?|hentai|rape|nude)", Pattern.CASE_INSENSITIVE));

    private final List<String> blockedTerms;

    public CommunityContentPolicy(@Value("${fimo.community.blocked-terms:}") String configuredTerms) {
        blockedTerms = Arrays.stream(configuredTerms.split(","))
                .map(this::normalize)
                .filter(term -> !term.isBlank())
                .distinct()
                .toList();
    }

    public void validate(String... values) {
        for (String value : values) {
            String normalized = normalize(maskBlatant(value));
            if (blockedTerms.stream().anyMatch(normalized::contains)) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                        "비방·욕설·혐오 표현은 작성할 수 없습니다.");
            }
        }
    }

    public String sanitize(String value) {
        String masked = maskBlatant(value);
        validate(masked);
        return masked;
    }

    public String sanitizeReview(String value) {
        String normalized = normalize(value);
        if (STRICT_REVIEW_BLOCK_RULES.stream().anyMatch(pattern -> pattern.matcher(normalized).find())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "선수 후기는 욕설·비방·혐오 표현 없이 작성해주세요.");
        }
        return sanitize(value);
    }

    public void validateNickname(String value) {
        String normalized = normalize(value);
        if (blockedTerms.stream().anyMatch(normalized::contains)
                || STRICT_REVIEW_BLOCK_RULES.stream().anyMatch(pattern -> pattern.matcher(normalized).find())
                || NICKNAME_ADULT_BLOCK_RULES.stream().anyMatch(pattern -> pattern.matcher(normalized).find())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "비방·혐오·욕설·성적인 표현은 닉네임에 사용할 수 없습니다.");
        }
    }

    public String maskBlatant(String value) {
        String masked = value == null ? "" : value;
        for (MaskRule rule : MASK_RULES) {
            masked = rule.pattern().matcher(masked).replaceAll(rule.replacement());
        }
        return masked;
    }

    private String normalize(String value) {
        if (value == null) return "";
        return Normalizer.normalize(value, Normalizer.Form.NFKC)
                .toLowerCase(Locale.ROOT)
                .replaceAll("[\\p{Z}\\p{P}\\p{S}]", "");
    }
}
