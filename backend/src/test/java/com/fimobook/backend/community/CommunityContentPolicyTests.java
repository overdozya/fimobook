package com.fimobook.backend.community;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import org.junit.jupiter.api.Test;
import org.springframework.web.server.ResponseStatusException;

class CommunityContentPolicyTests {

    private final CommunityContentPolicy policy = new CommunityContentPolicy("차단표현,혐오단어");

    @Test
    void rejectsBlockedTermsEvenWhenSpacedOrPunctuated() {
        assertThatThrownBy(() -> policy.validate("차 단-표현을 우회"))
                .isInstanceOf(ResponseStatusException.class)
                .hasMessageContaining("혐오 표현");
    }

    @Test
    void acceptsOrdinaryFootballDiscussion() {
        assertThatCode(() -> policy.validate("선수 비교 질문", "이 선수 체감이 어떤가요?"))
                .doesNotThrowAnyException();
    }

    @Test
    void masksBlatantProfanityAndSimpleObfuscationButLeavesMilderSlang() {
        assertThat(policy.sanitize("시발 씨 발 병신 병1신 개 새끼 존나"))
                .isEqualTo("** ** ** ** *** 존나");
    }

    @Test
    void preservesTheOrdinaryWordSibaljeom() {
        assertThat(policy.sanitize("논의의 시발점입니다."))
                .isEqualTo("논의의 시발점입니다.");
    }

    @Test
    void rejectsBroaderProfanityInPlayerReviews() {
        assertThatThrownBy(() -> policy.sanitizeReview("이 카드 존나 좋고 상대 수비를 씹어먹음"))
                .isInstanceOf(ResponseStatusException.class)
                .hasMessageContaining("선수 후기");
        assertThatThrownBy(() -> policy.sanitizeReview("니 엄마 병1신"))
                .isInstanceOf(ResponseStatusException.class);
        assertThatCode(() -> policy.sanitizeReview("수비 가담이 좋고 논의의 시발점이 됐습니다"))
                .doesNotThrowAnyException();
    }

    @Test
    void rejectsProfanityHateAndSexualNicknamesIncludingSimpleObfuscation() {
        for (String nickname : new String[] {
                "씨_발", "병1신", "한남충", "차단_표현", "섹_스", "야동왕", "포르노", "s3x", "p0rn"
        }) {
            assertThatThrownBy(() -> policy.validateNickname(nickname))
                    .as("nickname: %s", nickname)
                    .isInstanceOf(ResponseStatusException.class)
                    .hasMessageContaining("닉네임에 사용할 수 없습니다");
        }
    }

    @Test
    void acceptsOrdinaryNicknamesWithoutBlockingSibaljeom() {
        for (String nickname : new String[] { "이강인팬", "축구왕7", "시발점_리뷰" }) {
            assertThatCode(() -> policy.validateNickname(nickname)).doesNotThrowAnyException();
        }
    }
}
