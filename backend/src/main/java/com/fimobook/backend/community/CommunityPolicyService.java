package com.fimobook.backend.community;

import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

@Service
public class CommunityPolicyService {

    public static final String POLICY_TYPE = "COMMUNITY";
    public static final String CURRENT_VERSION = "2026-10-12.1";

    private final JdbcClient jdbcClient;

    public CommunityPolicyService(JdbcClient jdbcClient) {
        this.jdbcClient = jdbcClient;
    }

    public boolean accepted(long userId) {
        return jdbcClient.sql("""
                SELECT COUNT(*) > 0 FROM terms_acceptances
                 WHERE user_id=:userId AND policy_type=:type AND policy_version=:version
                """).param("userId", userId).param("type", POLICY_TYPE).param("version", CURRENT_VERSION)
                .query(Boolean.class).single();
    }

    public void accept(long userId) {
        jdbcClient.sql("""
                INSERT IGNORE INTO terms_acceptances (user_id, policy_type, policy_version)
                VALUES (:userId, :type, :version)
                """).param("userId", userId).param("type", POLICY_TYPE).param("version", CURRENT_VERSION).update();
    }

    public void requireAccepted(long userId) {
        boolean suspended = jdbcClient.sql("""
                SELECT community_suspended_until > UTC_TIMESTAMP()
                  FROM users WHERE id=:userId
                """).param("userId", userId).query(Boolean.class).optional().orElse(false);
        if (suspended) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN,
                    "커뮤니티 이용이 일시 정지된 계정입니다.");
        }
        if (!accepted(userId)) {
            throw new ResponseStatusException(HttpStatus.PRECONDITION_REQUIRED,
                    "커뮤니티 운영정책에 동의한 뒤 작성할 수 있습니다.");
        }
    }
}
