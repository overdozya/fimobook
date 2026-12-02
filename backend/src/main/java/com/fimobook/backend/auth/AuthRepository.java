package com.fimobook.backend.auth;

import java.time.Instant;
import java.util.Optional;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

@Repository
public class AuthRepository {

    public record User(long id, String email, String passwordHash, String displayName,
            boolean nicknameInitialized, Instant displayNameChangedAt) {
    }

    public enum SocialProvider {
        KAKAO, GOOGLE, APPLE
    }

    private final JdbcClient jdbcClient;

    public AuthRepository(JdbcClient jdbcClient) {
        this.jdbcClient = jdbcClient;
    }

    public Optional<User> findByIdentity(SocialProvider provider, String providerSubject) {
        return jdbcClient.sql("""
                SELECT u.id, u.email, u.password_hash, u.display_name,
                       u.nickname_initialized, u.display_name_changed_at
                  FROM user_identities identity
                  JOIN users u ON u.id=identity.user_id
                 WHERE identity.provider=:provider AND identity.provider_subject=:subject
                """).param("provider", provider.name()).param("subject", providerSubject)
                .query((rs, rowNum) -> mapUser(rs)).optional();
    }

    @Transactional
    public User findOrCreateSocial(SocialProvider provider, String providerSubject, String providerEmail,
            String displayName) {
        var existing = findByIdentity(provider, providerSubject);
        if (existing.isPresent()) {
            jdbcClient.sql("""
                    UPDATE user_identities
                       SET email=:email, last_login_at=NOW()
                     WHERE provider=:provider AND provider_subject=:subject
                    """).param("email", providerEmail).param("provider", provider.name())
                    .param("subject", providerSubject).update();
            return existing.get();
        }
        jdbcClient.sql("INSERT INTO users (email, password_hash, display_name) VALUES (NULL, NULL, :name)")
                .param("name", displayName).update();
        long userId = jdbcClient.sql("SELECT LAST_INSERT_ID()").query(Long.class).single();
        jdbcClient.sql("""
                INSERT INTO user_identities (user_id, provider, provider_subject, email)
                VALUES (:userId, :provider, :subject, :email)
                """).param("userId", userId).param("provider", provider.name())
                .param("subject", providerSubject).param("email", providerEmail).update();
        return findById(userId).orElseThrow();
    }

    public void delete(long userId) {
        jdbcClient.sql("DELETE FROM users WHERE id=:userId").param("userId", userId).update();
    }

    public Optional<User> findById(long id) {
        return jdbcClient.sql("""
                SELECT id, email, password_hash, display_name,
                       nickname_initialized, display_name_changed_at
                  FROM users WHERE id = :id
                """)
                .param("id", id)
                .query((rs, rowNum) -> mapUser(rs))
                .optional();
    }

    public Optional<User> findByEmail(String email) {
        return jdbcClient.sql("""
                SELECT id, email, password_hash, display_name,
                       nickname_initialized, display_name_changed_at
                  FROM users WHERE LOWER(email)=LOWER(:email)
                """)
                .param("email", email)
                .query((rs, rowNum) -> mapUser(rs))
                .optional();
    }

    public boolean isAdmin(long userId) {
        return jdbcClient.sql("SELECT is_admin FROM users WHERE id=:userId")
                .param("userId", userId)
                .query(Boolean.class)
                .optional()
                .orElse(false);
    }

    public boolean displayNameExists(String displayName, long excludedUserId) {
        return jdbcClient.sql("""
                SELECT EXISTS(
                    SELECT 1 FROM users
                     WHERE LOWER(display_name)=LOWER(:displayName) AND id<>:userId
                )
                """).param("displayName", displayName).param("userId", excludedUserId)
                .query(Boolean.class).single();
    }

    public boolean updateDisplayNameIfAvailable(long userId, String displayName) {
        return jdbcClient.sql("""
                UPDATE users
                   SET display_name=:displayName,
                       nickname_initialized=TRUE,
                       display_name_changed_at=NOW()
                 WHERE id=:userId
                   AND (nickname_initialized=FALSE
                        OR display_name_changed_at IS NULL
                        OR display_name_changed_at <= DATE_SUB(NOW(), INTERVAL 30 DAY))
                """).param("displayName", displayName).param("userId", userId).update() == 1;
    }

    private User mapUser(java.sql.ResultSet rs) throws java.sql.SQLException {
        var changedAt = rs.getTimestamp("display_name_changed_at");
        return new User(rs.getLong("id"), rs.getString("email"),
                rs.getString("password_hash"), rs.getString("display_name"),
                rs.getBoolean("nickname_initialized"), changedAt == null ? null : changedAt.toInstant());
    }
}
