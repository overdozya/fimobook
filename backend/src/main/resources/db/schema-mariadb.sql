CREATE DATABASE IF NOT EXISTS fimobook
    CHARACTER SET utf8mb4
    COLLATE utf8mb4_unicode_ci;

USE fimobook;

CREATE TABLE IF NOT EXISTS player_profiles (
    pid                 BIGINT       NOT NULL COMMENT '실제 선수 고유 ID',
    player_name_kor     VARCHAR(100) NOT NULL,
    player_name_eng     VARCHAR(150) NULL,
    nationality_id      BIGINT       NULL,
    nation_name         VARCHAR(100) NULL,
    birth_date          DATE         NULL,
    height_cm           SMALLINT     NULL,
    weight_kg           SMALLINT     NULL,
    main_foot           TINYINT      NULL,
    body_type_raw       VARCHAR(30)  NULL COMMENT 'FC Online 공식 체형 원문',
    body_build          VARCHAR(10)  NULL COMMENT '마름, 보통, 건장',
    is_unique_body      BOOLEAN      NULL COMMENT '공식 체형의 고유 여부',
    body_type_source    VARCHAR(50)  NULL,
    body_type_source_spid BIGINT     NULL,
    body_type_checked_at DATETIME    NULL,
    created_at          TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at          TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (pid),
    INDEX idx_player_profiles_name_kor (player_name_kor)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE player_profiles
    ADD COLUMN IF NOT EXISTS body_type_raw VARCHAR(30) NULL AFTER main_foot,
    ADD COLUMN IF NOT EXISTS body_build VARCHAR(10) NULL AFTER body_type_raw,
    ADD COLUMN IF NOT EXISTS is_unique_body BOOLEAN NULL AFTER body_build,
    ADD COLUMN IF NOT EXISTS body_type_source VARCHAR(50) NULL AFTER is_unique_body,
    ADD COLUMN IF NOT EXISTS body_type_source_spid BIGINT NULL AFTER body_type_source,
    ADD COLUMN IF NOT EXISTS body_type_checked_at DATETIME NULL AFTER body_type_source_spid;

CREATE TABLE IF NOT EXISTS player_classes (
    class_id            VARCHAR(100) NOT NULL,
    class_name          VARCHAR(150) NOT NULL,
    image_url           VARCHAR(500) NULL,
    display_order       INT          NULL,
    source_updated_at   DATETIME     NULL,
    created_at          TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at          TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (class_id),
    INDEX idx_player_classes_name (class_name)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE player_classes
    ADD COLUMN IF NOT EXISTS display_order INT NULL AFTER image_url;

CREATE TABLE IF NOT EXISTS nations (
    nation_id           BIGINT       NOT NULL,
    name_kor            VARCHAR(100) NOT NULL,
    name_eng            VARCHAR(100) NULL,
    is_visible          BOOLEAN      NOT NULL DEFAULT TRUE,
    flag_url            VARCHAR(500) NULL,
    PRIMARY KEY (nation_id)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS leagues (
    league_id           BIGINT       NOT NULL,
    name_kor            VARCHAR(150) NOT NULL,
    name_eng            VARCHAR(150) NULL,
    country_id          BIGINT       NULL,
    level               SMALLINT     NULL,
    logo_url            VARCHAR(500) NULL,
    PRIMARY KEY (league_id),
    INDEX idx_leagues_country (country_id)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS teams (
    team_id             BIGINT       NOT NULL,
    team_name           VARCHAR(150) NOT NULL,
    logo_url            VARCHAR(500) NULL,
    PRIMARY KEY (team_id),
    INDEX idx_teams_name (team_name)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS players (
    cid                 BIGINT       NOT NULL COMMENT '카드 고유 ID',
    pid                 BIGINT       NOT NULL COMMENT '실제 선수 고유 ID',
    player_name_kor     VARCHAR(100) NOT NULL,
    player_name_eng     VARCHAR(150) NULL,
    player_image_url    VARCHAR(500) NULL,
    background_image_url VARCHAR(500) NULL,
    overall_rating      SMALLINT     NOT NULL,
    primary_position    VARCHAR(10)  NOT NULL,
    potential_position VARCHAR(100)  NULL,
    team_id             BIGINT       NULL,
    team_name           VARCHAR(150) NULL,
    league_id           BIGINT       NULL,
    league_name         VARCHAR(150) NULL,
    nationality_id      BIGINT       NULL,
    nation_name         VARCHAR(100) NULL,
    height_cm           SMALLINT     NULL,
    weight_kg           SMALLINT     NULL,
    main_foot           TINYINT      NULL COMMENT '1: 오른발, 2: 왼발',
    weak_foot_rating    TINYINT      NULL,
    att_work_rate       TINYINT      NULL COMMENT '공식 값 0: 보통, 1: 낮음, 2: 높음',
    def_work_rate       TINYINT      NULL COMMENT '공식 값 0: 보통, 1: 낮음, 2: 높음',
    stamina_stat        SMALLINT     NULL COMMENT '공식 STA 원본 능력치',
    skill_moves_level   TINYINT      NULL,
    skill_moves_name    VARCHAR(100) NULL,
    player_year         SMALLINT     NULL,

    stats_data          JSON         NULL COMMENT '현재 상세 화면의 ACC, FIN 등 능력치',
    prices_data         JSON         NULL COMMENT '현재 상세 화면의 n8Price0~15',
    traits_data         JSON         NULL COMMENT '현재 상세 화면의 Trait 배열',
    raw_data            JSON         NULL COMMENT '아직 컬럼화하지 않은 원본 필드 보존',

    created_at          TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at          TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP
                                      ON UPDATE CURRENT_TIMESTAMP,

    PRIMARY KEY (cid),
    INDEX idx_players_pid (pid),
    INDEX idx_players_name_kor (player_name_kor),
    INDEX idx_players_position (primary_position),
    INDEX idx_players_team_id (team_id)
) ENGINE=InnoDB
  DEFAULT CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

ALTER TABLE players
    ADD COLUMN IF NOT EXISTS att_work_rate TINYINT NULL AFTER weak_foot_rating,
    ADD COLUMN IF NOT EXISTS def_work_rate TINYINT NULL AFTER att_work_rate,
    ADD COLUMN IF NOT EXISTS stamina_stat SMALLINT NULL AFTER def_work_rate,
    ADD COLUMN IF NOT EXISTS is_tradeable BOOLEAN NOT NULL DEFAULT TRUE AFTER player_year,
    ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE AFTER is_tradeable,
    ADD COLUMN IF NOT EXISTS positions_data JSON NULL AFTER traits_data,
    ADD COLUMN IF NOT EXISTS play_styles_data JSON NULL AFTER positions_data,
    ADD COLUMN IF NOT EXISTS skills_data JSON NULL AFTER play_styles_data,
    ADD COLUMN IF NOT EXISTS price_checked_at DATETIME NULL AFTER raw_data,
    ADD COLUMN IF NOT EXISTS source_seen_at DATETIME NULL AFTER price_checked_at,
    ADD INDEX IF NOT EXISTS idx_players_league_id (league_id),
    ADD INDEX IF NOT EXISTS idx_players_nationality_id (nationality_id),
    ADD INDEX IF NOT EXISTS idx_players_ovr (overall_rating),
    ADD INDEX IF NOT EXISTS idx_players_work_rate (att_work_rate, def_work_rate),
    ADD INDEX IF NOT EXISTS idx_players_stamina (stamina_stat),
    ADD INDEX IF NOT EXISTS idx_players_active_name (is_active, player_name_kor),
    ADD INDEX IF NOT EXISTS idx_players_catalog_rank
        (is_active, is_tradeable, overall_rating, cid);

-- Older development revisions briefly stored one inferred class on players.
-- Official class filters overlap, so card_classes is the only source of truth.
ALTER TABLE players
    DROP INDEX IF EXISTS idx_players_class_id,
    DROP COLUMN IF EXISTS class_image_url,
    DROP COLUMN IF EXISTS class_name,
    DROP COLUMN IF EXISTS class_id;

CREATE TABLE IF NOT EXISTS card_classes (
    cid                 BIGINT       NOT NULL,
    class_id            VARCHAR(100) NOT NULL,
    PRIMARY KEY (cid, class_id),
    INDEX idx_card_classes_filter (class_id, cid),
    CONSTRAINT fk_card_classes_player FOREIGN KEY (cid) REFERENCES players (cid) ON DELETE CASCADE,
    CONSTRAINT fk_card_classes_class FOREIGN KEY (class_id) REFERENCES player_classes (class_id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS card_positions (
    cid                 BIGINT      NOT NULL,
    position_code       VARCHAR(10) NOT NULL,
    position_kind       VARCHAR(20) NOT NULL COMMENT 'PRIMARY, POTENTIAL, SECONDARY, TERTIARY',
    penalty             SMALLINT    NULL,
    sort_order          SMALLINT    NOT NULL DEFAULT 0,
    PRIMARY KEY (cid, position_kind, position_code),
    INDEX idx_card_positions_filter (position_code, position_kind),
    CONSTRAINT fk_card_positions_player FOREIGN KEY (cid) REFERENCES players (cid) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS traits (
    trait_id            BIGINT       NOT NULL,
    trait_name          VARCHAR(100) NOT NULL,
    asset_key           VARCHAR(100) NULL,
    icon_url            VARCHAR(500) NULL,
    PRIMARY KEY (trait_id),
    INDEX idx_traits_name (trait_name)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS card_traits (
    cid                 BIGINT NOT NULL,
    trait_id            BIGINT NOT NULL,
    PRIMARY KEY (cid, trait_id),
    INDEX idx_card_traits_trait (trait_id, cid),
    CONSTRAINT fk_card_traits_player FOREIGN KEY (cid) REFERENCES players (cid) ON DELETE CASCADE,
    CONSTRAINT fk_card_traits_trait FOREIGN KEY (trait_id) REFERENCES traits (trait_id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS play_styles (
    play_style_id       VARCHAR(100) NOT NULL,
    play_style_name     VARCHAR(100) NULL,
    description         VARCHAR(500) NULL,
    icon_url            VARCHAR(500) NULL,
    PRIMARY KEY (play_style_id)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS card_play_styles (
    cid                 BIGINT       NOT NULL,
    play_style_id       VARCHAR(100) NOT NULL,
    slot_order          SMALLINT     NOT NULL DEFAULT 0,
    is_original         BOOLEAN      NOT NULL DEFAULT FALSE,
    PRIMARY KEY (cid, play_style_id),
    INDEX idx_card_play_styles_style (play_style_id, cid),
    CONSTRAINT fk_card_play_styles_player FOREIGN KEY (cid) REFERENCES players (cid) ON DELETE CASCADE,
    CONSTRAINT fk_card_play_styles_style FOREIGN KEY (play_style_id) REFERENCES play_styles (play_style_id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS skills (
    skill_id            VARCHAR(100) NOT NULL,
    skill_name          VARCHAR(100) NULL,
    icon_url            VARCHAR(500) NULL,
    PRIMARY KEY (skill_id)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS card_skills (
    cid                 BIGINT       NOT NULL,
    skill_id            VARCHAR(100) NOT NULL,
    skill_level         SMALLINT     NOT NULL DEFAULT 0,
    PRIMARY KEY (cid, skill_id),
    INDEX idx_card_skills_skill (skill_id, cid),
    CONSTRAINT fk_card_skills_player FOREIGN KEY (cid) REFERENCES players (cid) ON DELETE CASCADE,
    CONSTRAINT fk_card_skills_skill FOREIGN KEY (skill_id) REFERENCES skills (skill_id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS card_prices_current (
    cid                 BIGINT      NOT NULL,
    enhancement_level   TINYINT     NOT NULL,
    price               BIGINT      NOT NULL DEFAULT 0,
    observed_at         DATETIME    NOT NULL,
    changed_at          DATETIME    NOT NULL,
    PRIMARY KEY (cid, enhancement_level),
    INDEX idx_card_prices_filter (enhancement_level, price, cid),
    CONSTRAINT fk_card_prices_current_player FOREIGN KEY (cid) REFERENCES players (cid) ON DELETE CASCADE,
    CONSTRAINT chk_card_prices_current_level CHECK (enhancement_level BETWEEN 0 AND 15)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS card_price_history (
    id                  BIGINT      NOT NULL AUTO_INCREMENT,
    cid                 BIGINT      NOT NULL,
    enhancement_level   TINYINT     NOT NULL,
    price               BIGINT      NOT NULL,
    observed_at         DATETIME    NOT NULL,
    PRIMARY KEY (id),
    INDEX idx_card_price_history_card (cid, enhancement_level, observed_at),
    INDEX idx_card_price_history_observed (observed_at),
    CONSTRAINT fk_card_price_history_player FOREIGN KEY (cid) REFERENCES players (cid) ON DELETE CASCADE,
    CONSTRAINT chk_card_price_history_level CHECK (enhancement_level BETWEEN 0 AND 15)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS player_engagement_hourly (
    cid                 BIGINT      NOT NULL,
    bucket_start        DATETIME    NOT NULL COMMENT 'UTC hour bucket',
    search_clicks       INT         NOT NULL DEFAULT 0,
    detail_views        INT         NOT NULL DEFAULT 0,
    updated_at          TIMESTAMP   NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (cid, bucket_start),
    INDEX idx_player_engagement_recent (bucket_start, cid),
    CONSTRAINT fk_player_engagement_player FOREIGN KEY (cid) REFERENCES players (cid) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS data_sync_runs (
    id                  BIGINT       NOT NULL AUTO_INCREMENT,
    sync_type           VARCHAR(30)  NOT NULL,
    source_id           VARCHAR(100) NULL,
    status              VARCHAR(20)  NOT NULL,
    reported_count      INT          NULL,
    processed_count     INT          NOT NULL DEFAULT 0,
    inserted_count      INT          NOT NULL DEFAULT 0,
    updated_count       INT          NOT NULL DEFAULT 0,
    error_message       VARCHAR(1000) NULL,
    started_at          DATETIME     NOT NULL,
    completed_at        DATETIME     NULL,
    PRIMARY KEY (id),
    INDEX idx_data_sync_runs_started (sync_type, started_at)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS price_refresh_jobs (
    pid                 BIGINT       NOT NULL COMMENT '동일 실제 선수의 중복 작업 제거 키',
    requested_cid       BIGINT       NOT NULL,
    status              VARCHAR(20)  NOT NULL DEFAULT 'PENDING',
    attempts            SMALLINT     NOT NULL DEFAULT 0,
    available_at        DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    locked_at           DATETIME     NULL,
    last_error          VARCHAR(1000) NULL,
    created_at          TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at          TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (pid),
    INDEX idx_price_refresh_jobs_poll (status, available_at),
    CONSTRAINT fk_price_refresh_jobs_player FOREIGN KEY (requested_cid) REFERENCES players (cid) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS users (
    id            BIGINT       NOT NULL AUTO_INCREMENT,
    email         VARCHAR(255) NULL,
    password_hash VARCHAR(100) NULL,
    display_name  VARCHAR(50)  NOT NULL,
    nickname_initialized BOOLEAN NOT NULL DEFAULT FALSE,
    display_name_changed_at DATETIME NULL,
    level_floor   SMALLINT     NOT NULL DEFAULT 1,
    is_admin      BOOLEAN      NOT NULL DEFAULT FALSE,
    community_suspended_until DATETIME NULL,
    created_at    TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at    TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uk_users_email (email),
    CONSTRAINT chk_users_level_floor CHECK (level_floor >= 1)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE users
    ADD COLUMN IF NOT EXISTS nickname_initialized BOOLEAN NOT NULL DEFAULT FALSE AFTER display_name;
ALTER TABLE users
    ADD COLUMN IF NOT EXISTS display_name_changed_at DATETIME NULL AFTER nickname_initialized;
ALTER TABLE users
    ADD COLUMN IF NOT EXISTS level_floor SMALLINT NOT NULL DEFAULT 1 AFTER display_name_changed_at;
ALTER TABLE users
    ADD COLUMN IF NOT EXISTS is_admin BOOLEAN NOT NULL DEFAULT FALSE AFTER level_floor;
ALTER TABLE users
    ADD COLUMN IF NOT EXISTS community_suspended_until DATETIME NULL AFTER is_admin;
ALTER TABLE users MODIFY email VARCHAR(255) NULL;
ALTER TABLE users MODIFY password_hash VARCHAR(100) NULL;

CREATE TABLE IF NOT EXISTS user_identities (
    user_id          BIGINT       NOT NULL,
    provider         VARCHAR(20)  NOT NULL,
    provider_subject VARCHAR(255) NOT NULL,
    email            VARCHAR(255) NULL,
    created_at       TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    last_login_at    TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (provider, provider_subject),
    INDEX idx_user_identities_user (user_id),
    CONSTRAINT fk_user_identities_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
    CONSTRAINT chk_user_identities_provider CHECK (provider IN ('KAKAO', 'GOOGLE', 'APPLE'))
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS public_service_requests (
    request_id         CHAR(36)     NOT NULL,
    request_type       VARCHAR(30)  NOT NULL,
    provider           VARCHAR(20)  NULL,
    account_identifier VARCHAR(255) NULL,
    contact_email      VARCHAR(255) NOT NULL,
    message            VARCHAR(500) NULL,
    status             VARCHAR(20)  NOT NULL DEFAULT 'PENDING',
    created_at         TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    resolved_at        DATETIME     NULL,
    PRIMARY KEY (request_id),
    INDEX idx_public_service_requests_status_created (status, created_at),
    INDEX idx_public_service_requests_contact_created (contact_email, created_at),
    CONSTRAINT chk_public_service_requests_type
        CHECK (request_type IN ('ACCOUNT_DELETION', 'PRIVACY_INQUIRY')),
    CONSTRAINT chk_public_service_requests_provider
        CHECK (provider IS NULL OR provider IN ('KAKAO', 'GOOGLE', 'APPLE', 'LEGACY')),
    CONSTRAINT chk_public_service_requests_status
        CHECK (status IN ('PENDING', 'VERIFYING', 'COMPLETED', 'REJECTED'))
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE public_service_requests ADD COLUMN IF NOT EXISTS resolution_note VARCHAR(500) NOT NULL DEFAULT '';
ALTER TABLE public_service_requests ADD COLUMN IF NOT EXISTS handled_by_user_id BIGINT NULL;
ALTER TABLE public_service_requests DROP FOREIGN KEY IF EXISTS fk_public_request_handler;
ALTER TABLE public_service_requests ADD CONSTRAINT fk_public_request_handler
    FOREIGN KEY (handled_by_user_id) REFERENCES users (id) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS reviews (
    id         BIGINT       NOT NULL AUTO_INCREMENT,
    user_id    BIGINT       NOT NULL,
    cid        BIGINT       NOT NULL,
    rating     TINYINT      NOT NULL,
    content    VARCHAR(100) NOT NULL,
    likes      INT          NOT NULL DEFAULT 0,
    dislikes   INT          NOT NULL DEFAULT 0,
    created_at TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    moderation_status VARCHAR(20) NOT NULL DEFAULT 'VISIBLE',
    hidden_until DATETIME NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uk_reviews_user_card (user_id, cid),
    INDEX idx_reviews_cid_created (cid, created_at),
    INDEX idx_reviews_user_id (user_id),
    CONSTRAINT fk_reviews_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
    CONSTRAINT fk_reviews_player FOREIGN KEY (cid) REFERENCES players (cid) ON DELETE CASCADE,
    CONSTRAINT chk_reviews_rating CHECK (rating BETWEEN 1 AND 5)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE reviews
    ADD COLUMN IF NOT EXISTS moderation_status VARCHAR(20) NOT NULL DEFAULT 'VISIBLE' AFTER dislikes,
    ADD COLUMN IF NOT EXISTS hidden_until DATETIME NULL AFTER moderation_status;
ALTER TABLE reviews DROP CONSTRAINT IF EXISTS chk_reviews_moderation_status;
ALTER TABLE reviews ADD CONSTRAINT IF NOT EXISTS chk_reviews_moderation_status
    CHECK (moderation_status IN ('VISIBLE', 'TEMP_HIDDEN', 'REMOVED'));

CREATE TABLE IF NOT EXISTS review_reports (
    review_id        BIGINT      NOT NULL,
    reporter_user_id BIGINT      NOT NULL,
    reason           VARCHAR(20) NOT NULL,
    status           VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    created_at       TIMESTAMP   NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (review_id, reporter_user_id),
    INDEX idx_review_reports_status_created (status, created_at),
    CONSTRAINT fk_review_reports_review FOREIGN KEY (review_id) REFERENCES reviews (id) ON DELETE CASCADE,
    CONSTRAINT fk_review_reports_reporter FOREIGN KEY (reporter_user_id) REFERENCES users (id) ON DELETE CASCADE,
    CONSTRAINT chk_review_reports_reason CHECK (reason IN ('ABUSE', 'HATE', 'THREAT_PRIVACY', 'SPAM', 'ILLEGAL', 'OTHER')),
    CONSTRAINT chk_review_reports_status CHECK (status IN ('PENDING', 'RESOLVED', 'REJECTED'))
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE review_reports DROP CONSTRAINT IF EXISTS chk_review_reports_reason;
ALTER TABLE review_reports ADD CONSTRAINT IF NOT EXISTS chk_review_reports_reason
    CHECK (reason IN ('ABUSE', 'HATE', 'THREAT_PRIVACY', 'SPAM', 'ILLEGAL', 'OTHER'));

CREATE TABLE IF NOT EXISTS favorite_players (
    user_id    BIGINT    NOT NULL,
    cid        BIGINT    NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, cid),
    INDEX idx_favorite_players_user_created (user_id, created_at),
    CONSTRAINT fk_favorite_players_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
    CONSTRAINT fk_favorite_players_player FOREIGN KEY (cid) REFERENCES players (cid) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS auth_refresh_tokens (
    id          BIGINT      NOT NULL AUTO_INCREMENT,
    user_id     BIGINT      NOT NULL,
    token_hash  CHAR(64)    NOT NULL,
    expires_at  DATETIME    NOT NULL,
    revoked_at  DATETIME    NULL,
    created_at  TIMESTAMP   NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uk_auth_refresh_token_hash (token_hash),
    INDEX idx_auth_refresh_tokens_user (user_id),
    INDEX idx_auth_refresh_tokens_expiry (expires_at),
    CONSTRAINT fk_auth_refresh_tokens_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS coupons (
    id          BIGINT       NOT NULL AUTO_INCREMENT,
    title       VARCHAR(100) NOT NULL,
    code        VARCHAR(100) NOT NULL,
    description VARCHAR(255) NULL,
    expires_at  DATETIME     NULL,
    is_active   BOOLEAN      NOT NULL DEFAULT TRUE,
    created_by  BIGINT       NULL,
    created_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    INDEX idx_coupons_active_expiry (is_active, expires_at, created_at),
    CONSTRAINT fk_coupons_creator FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE coupons DROP FOREIGN KEY IF EXISTS fk_coupons_creator;
ALTER TABLE coupons MODIFY created_by BIGINT NULL;
ALTER TABLE coupons ADD CONSTRAINT fk_coupons_creator
    FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS review_reactions (
    review_id   BIGINT      NOT NULL,
    user_id     BIGINT      NOT NULL,
    reaction    VARCHAR(10) NOT NULL,
    created_at  TIMESTAMP   NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at  TIMESTAMP   NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (review_id, user_id),
    INDEX idx_review_reactions_user (user_id),
    CONSTRAINT fk_review_reactions_review FOREIGN KEY (review_id) REFERENCES reviews (id) ON DELETE CASCADE,
    CONSTRAINT fk_review_reactions_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
    CONSTRAINT chk_review_reactions_type CHECK (reaction IN ('like', 'dislike'))
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS squads (
    id         BIGINT       NOT NULL AUTO_INCREMENT,
    user_id    BIGINT       NOT NULL,
    slot_number TINYINT     NOT NULL DEFAULT 1,
    name       VARCHAR(100) NOT NULL DEFAULT '스쿼드 1',
    formation_id VARCHAR(50) NOT NULL DEFAULT '433_holding',
    visibility VARCHAR(10)  NOT NULL DEFAULT 'PUBLIC',
    created_at TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uk_squads_user_slot (user_id, slot_number),
    CONSTRAINT chk_squads_slot_number CHECK (slot_number BETWEEN 1 AND 4),
    CONSTRAINT fk_squads_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE squads
    ADD COLUMN IF NOT EXISTS slot_number TINYINT NOT NULL DEFAULT 1 AFTER user_id,
    ADD COLUMN IF NOT EXISTS formation_id VARCHAR(50) NOT NULL DEFAULT '433_holding' AFTER name,
    ADD COLUMN IF NOT EXISTS visibility VARCHAR(10) NOT NULL DEFAULT 'PUBLIC' AFTER formation_id;
ALTER TABLE squads MODIFY visibility VARCHAR(10) NOT NULL DEFAULT 'PUBLIC';
ALTER TABLE squads ADD COLUMN IF NOT EXISTS revision BIGINT NOT NULL DEFAULT 0;
ALTER TABLE squads DROP CONSTRAINT IF EXISTS chk_squads_visibility;
ALTER TABLE squads ADD CONSTRAINT IF NOT EXISTS chk_squads_visibility CHECK (visibility IN ('PRIVATE', 'PUBLIC'));
UPDATE squads SET name='스쿼드 1' WHERE slot_number=1 AND name IN ('내 스쿼드', '나의 베스트 11');
ALTER TABLE squads MODIFY name VARCHAR(100) NOT NULL DEFAULT '스쿼드 1';
ALTER TABLE squads ADD UNIQUE INDEX IF NOT EXISTS uk_squads_user_slot (user_id, slot_number);
ALTER TABLE squads DROP INDEX IF EXISTS uk_squads_user_name;

CREATE TABLE IF NOT EXISTS squad_players (
    squad_id BIGINT      NOT NULL,
    slot_id  VARCHAR(10) NOT NULL,
    cid      BIGINT      NOT NULL,
    evolution_level TINYINT NOT NULL DEFAULT 0,
    training_level TINYINT NOT NULL DEFAULT 0,
    skill_levels JSON NULL,
    configured_play_styles JSON NULL,
    PRIMARY KEY (squad_id, slot_id),
    UNIQUE KEY uk_squad_card (squad_id, cid),
    CONSTRAINT fk_squad_players_squad FOREIGN KEY (squad_id) REFERENCES squads (id) ON DELETE CASCADE,
    CONSTRAINT fk_squad_players_player FOREIGN KEY (cid) REFERENCES players (cid) ON DELETE RESTRICT,
    CONSTRAINT chk_squad_players_evolution CHECK (evolution_level BETWEEN 0 AND 15),
    CONSTRAINT chk_squad_players_training CHECK (training_level BETWEEN 0 AND 10)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE squad_players
    ADD COLUMN IF NOT EXISTS evolution_level TINYINT NOT NULL DEFAULT 0 CHECK (evolution_level BETWEEN 0 AND 15),
    ADD COLUMN IF NOT EXISTS training_level TINYINT NOT NULL DEFAULT 0 CHECK (training_level BETWEEN 0 AND 10) AFTER evolution_level,
    ADD COLUMN IF NOT EXISTS skill_levels JSON NULL AFTER evolution_level,
    ADD COLUMN IF NOT EXISTS configured_play_styles JSON NULL AFTER skill_levels;

CREATE TABLE IF NOT EXISTS community_posts (
    id            BIGINT       NOT NULL AUTO_INCREMENT,
    user_id       BIGINT       NOT NULL,
    category      VARCHAR(20)  NOT NULL,
    title         VARCHAR(100) NOT NULL,
    content       TEXT         NOT NULL,
    formation_id  VARCHAR(50)  NULL,
    view_count    INT          NOT NULL DEFAULT 0,
    likes         INT          NOT NULL DEFAULT 0,
    moderation_status VARCHAR(20) NOT NULL DEFAULT 'VISIBLE',
    hidden_until  DATETIME     NULL,
    created_at    TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at    TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    INDEX idx_community_posts_category_created (category, created_at),
    INDEX idx_community_posts_created (created_at),
    CONSTRAINT fk_community_posts_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
    CONSTRAINT chk_community_posts_category CHECK (category IN ('FREE', 'QUESTION'))
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE community_posts
    ADD COLUMN IF NOT EXISTS moderation_status VARCHAR(20) NOT NULL DEFAULT 'VISIBLE' AFTER likes,
    ADD COLUMN IF NOT EXISTS hidden_until DATETIME NULL AFTER moderation_status;
ALTER TABLE community_posts DROP CONSTRAINT IF EXISTS chk_community_posts_moderation_status;
ALTER TABLE community_posts ADD CONSTRAINT IF NOT EXISTS chk_community_posts_moderation_status
    CHECK (moderation_status IN ('VISIBLE', 'TEMP_HIDDEN', 'REMOVED'));

UPDATE community_posts SET category='FREE' WHERE category='SQUAD';
UPDATE community_posts SET category='FREE' WHERE category IN ('INFO', 'REAL');
ALTER TABLE community_posts DROP CONSTRAINT IF EXISTS chk_community_posts_category;
ALTER TABLE community_posts
    ADD CONSTRAINT IF NOT EXISTS chk_community_posts_category
    CHECK (category IN ('FREE', 'QUESTION'));

CREATE TABLE IF NOT EXISTS community_post_squad_players (
    post_id                  BIGINT      NOT NULL,
    slot_id                  VARCHAR(10) NOT NULL,
    cid                      BIGINT      NOT NULL,
    evolution_level          TINYINT     NOT NULL DEFAULT 0,
    training_level           TINYINT     NOT NULL DEFAULT 0,
    skill_levels             JSON        NULL,
    configured_play_styles   JSON        NULL,
    PRIMARY KEY (post_id, slot_id),
    UNIQUE KEY uk_community_post_card (post_id, cid),
    CONSTRAINT fk_community_post_squad_post FOREIGN KEY (post_id) REFERENCES community_posts (id) ON DELETE CASCADE,
    CONSTRAINT fk_community_post_squad_player FOREIGN KEY (cid) REFERENCES players (cid) ON DELETE RESTRICT,
    CONSTRAINT chk_community_post_squad_evolution CHECK (evolution_level BETWEEN 0 AND 15),
    CONSTRAINT chk_community_post_squad_training CHECK (training_level BETWEEN 0 AND 10)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE community_post_squad_players
    ADD COLUMN IF NOT EXISTS training_level TINYINT NOT NULL DEFAULT 0 CHECK (training_level BETWEEN 0 AND 10) AFTER evolution_level;

CREATE TABLE IF NOT EXISTS community_comments (
    id          BIGINT       NOT NULL AUTO_INCREMENT,
    post_id     BIGINT       NOT NULL,
    user_id     BIGINT       NOT NULL,
    content     VARCHAR(500) NOT NULL,
    created_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    moderation_status VARCHAR(20) NOT NULL DEFAULT 'VISIBLE',
    hidden_until DATETIME NULL,
    PRIMARY KEY (id),
    INDEX idx_community_comments_post_created (post_id, created_at),
    CONSTRAINT fk_community_comments_post FOREIGN KEY (post_id) REFERENCES community_posts (id) ON DELETE CASCADE,
    CONSTRAINT fk_community_comments_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE community_comments
    ADD COLUMN IF NOT EXISTS moderation_status VARCHAR(20) NOT NULL DEFAULT 'VISIBLE' AFTER content,
    ADD COLUMN IF NOT EXISTS hidden_until DATETIME NULL AFTER moderation_status;
ALTER TABLE community_comments DROP CONSTRAINT IF EXISTS chk_community_comments_moderation_status;
ALTER TABLE community_comments ADD CONSTRAINT IF NOT EXISTS chk_community_comments_moderation_status
    CHECK (moderation_status IN ('VISIBLE', 'TEMP_HIDDEN', 'REMOVED'));

CREATE TABLE IF NOT EXISTS community_comment_reports (
    comment_id       BIGINT      NOT NULL,
    reporter_user_id BIGINT      NOT NULL,
    reason           VARCHAR(20) NOT NULL,
    status           VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    created_at       TIMESTAMP   NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (comment_id, reporter_user_id),
    INDEX idx_comment_reports_status_created (status, created_at),
    CONSTRAINT fk_comment_reports_comment FOREIGN KEY (comment_id) REFERENCES community_comments (id) ON DELETE CASCADE,
    CONSTRAINT fk_comment_reports_reporter FOREIGN KEY (reporter_user_id) REFERENCES users (id) ON DELETE CASCADE,
    CONSTRAINT chk_comment_reports_reason CHECK (reason IN ('ABUSE', 'HATE', 'THREAT_PRIVACY', 'SPAM', 'ILLEGAL', 'OTHER')),
    CONSTRAINT chk_comment_reports_status CHECK (status IN ('PENDING', 'RESOLVED', 'REJECTED'))
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE community_comment_reports DROP CONSTRAINT IF EXISTS chk_comment_reports_reason;
ALTER TABLE community_comment_reports ADD CONSTRAINT IF NOT EXISTS chk_comment_reports_reason
    CHECK (reason IN ('ABUSE', 'HATE', 'THREAT_PRIVACY', 'SPAM', 'ILLEGAL', 'OTHER'));

CREATE TABLE IF NOT EXISTS terms_acceptances (
    user_id        BIGINT      NOT NULL,
    policy_type    VARCHAR(30) NOT NULL,
    policy_version VARCHAR(30) NOT NULL,
    accepted_at    TIMESTAMP   NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, policy_type, policy_version),
    INDEX idx_terms_acceptances_policy (policy_type, policy_version),
    CONSTRAINT fk_terms_acceptances_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
    CONSTRAINT chk_terms_acceptances_type CHECK (policy_type IN ('COMMUNITY'))
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS community_polls (
    post_id     BIGINT    NOT NULL,
    created_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (post_id),
    CONSTRAINT fk_community_polls_post FOREIGN KEY (post_id) REFERENCES community_posts (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS community_poll_options (
    id           BIGINT       NOT NULL AUTO_INCREMENT,
    post_id      BIGINT       NOT NULL,
    option_order TINYINT      NOT NULL,
    label        VARCHAR(100) NOT NULL,
    cid          BIGINT       NULL,
    votes        INT          NOT NULL DEFAULT 0,
    PRIMARY KEY (id),
    UNIQUE KEY uk_community_poll_option_order (post_id, option_order),
    UNIQUE KEY uk_community_poll_option_post_id (post_id, id),
    INDEX idx_community_poll_options_cid (cid),
    CONSTRAINT fk_community_poll_options_post FOREIGN KEY (post_id) REFERENCES community_polls (post_id) ON DELETE CASCADE,
    CONSTRAINT fk_community_poll_options_player FOREIGN KEY (cid) REFERENCES players (cid) ON DELETE RESTRICT,
    CONSTRAINT chk_community_poll_option_order CHECK (option_order BETWEEN 0 AND 1)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS community_poll_votes (
    post_id     BIGINT    NOT NULL,
    user_id     BIGINT    NOT NULL,
    option_id   BIGINT    NOT NULL,
    created_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (post_id, user_id),
    INDEX idx_community_poll_votes_option (option_id),
    CONSTRAINT fk_community_poll_votes_option FOREIGN KEY (post_id, option_id)
        REFERENCES community_poll_options (post_id, id) ON DELETE CASCADE,
    CONSTRAINT fk_community_poll_votes_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS community_post_reactions (
    post_id     BIGINT    NOT NULL,
    user_id     BIGINT    NOT NULL,
    created_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (post_id, user_id),
    CONSTRAINT fk_community_reactions_post FOREIGN KEY (post_id) REFERENCES community_posts (id) ON DELETE CASCADE,
    CONSTRAINT fk_community_reactions_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS community_post_bookmarks (
    post_id     BIGINT    NOT NULL,
    user_id     BIGINT    NOT NULL,
    created_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (post_id, user_id),
    INDEX idx_community_bookmarks_user_created (user_id, created_at),
    CONSTRAINT fk_community_bookmarks_post FOREIGN KEY (post_id) REFERENCES community_posts (id) ON DELETE CASCADE,
    CONSTRAINT fk_community_bookmarks_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS community_post_reports (
    post_id           BIGINT      NOT NULL,
    reporter_user_id  BIGINT      NOT NULL,
    reason            VARCHAR(20) NOT NULL,
    status            VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    created_at        TIMESTAMP   NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (post_id, reporter_user_id),
    INDEX idx_community_post_reports_status_created (status, created_at),
    CONSTRAINT fk_community_post_reports_post FOREIGN KEY (post_id) REFERENCES community_posts (id) ON DELETE CASCADE,
    CONSTRAINT fk_community_post_reports_reporter FOREIGN KEY (reporter_user_id) REFERENCES users (id) ON DELETE CASCADE,
    CONSTRAINT chk_community_post_reports_reason CHECK (reason IN ('ABUSE', 'HATE', 'THREAT_PRIVACY', 'SPAM', 'ILLEGAL', 'OTHER')),
    CONSTRAINT chk_community_post_reports_status CHECK (status IN ('PENDING', 'RESOLVED', 'REJECTED'))
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE community_post_reports DROP CONSTRAINT IF EXISTS chk_community_post_reports_reason;
ALTER TABLE community_post_reports ADD CONSTRAINT IF NOT EXISTS chk_community_post_reports_reason
    CHECK (reason IN ('ABUSE', 'HATE', 'THREAT_PRIVACY', 'SPAM', 'ILLEGAL', 'OTHER'));

CREATE TABLE IF NOT EXISTS community_user_reports (
    reported_user_id  BIGINT      NOT NULL,
    reporter_user_id  BIGINT      NOT NULL,
    reason            VARCHAR(20) NOT NULL,
    status            VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    created_at        TIMESTAMP   NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (reported_user_id, reporter_user_id),
    INDEX idx_community_user_reports_status_created (status, created_at),
    CONSTRAINT fk_community_user_reports_target FOREIGN KEY (reported_user_id) REFERENCES users (id) ON DELETE CASCADE,
    CONSTRAINT fk_community_user_reports_reporter FOREIGN KEY (reporter_user_id) REFERENCES users (id) ON DELETE CASCADE,
    CONSTRAINT chk_community_user_reports_reason CHECK (reason IN ('ABUSE', 'HATE', 'THREAT_PRIVACY', 'SPAM', 'ILLEGAL', 'OTHER')),
    CONSTRAINT chk_community_user_reports_status CHECK (status IN ('PENDING', 'RESOLVED', 'REJECTED'))
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE community_user_reports DROP CONSTRAINT IF EXISTS chk_community_user_reports_reason;
ALTER TABLE community_user_reports ADD CONSTRAINT IF NOT EXISTS chk_community_user_reports_reason
    CHECK (reason IN ('ABUSE', 'HATE', 'THREAT_PRIVACY', 'SPAM', 'ILLEGAL', 'OTHER'));

CREATE TABLE IF NOT EXISTS community_user_blocks (
    blocker_user_id BIGINT    NOT NULL,
    blocked_user_id BIGINT    NOT NULL,
    created_at      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (blocker_user_id, blocked_user_id),
    INDEX idx_community_user_blocks_target (blocked_user_id),
    CONSTRAINT fk_community_user_blocks_blocker FOREIGN KEY (blocker_user_id) REFERENCES users (id) ON DELETE CASCADE,
    CONSTRAINT fk_community_user_blocks_target FOREIGN KEY (blocked_user_id) REFERENCES users (id) ON DELETE CASCADE,
    CONSTRAINT chk_community_user_blocks_self CHECK (blocker_user_id <> blocked_user_id)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS moderation_actions (
    id                BIGINT      NOT NULL AUTO_INCREMENT,
    target_type       VARCHAR(20) NOT NULL,
    target_id         BIGINT      NOT NULL,
    decision          VARCHAR(20) NOT NULL,
    moderator_user_id BIGINT      NULL,
    created_at        TIMESTAMP   NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    INDEX idx_moderation_actions_target (target_type, target_id, created_at),
    INDEX idx_moderation_actions_moderator (moderator_user_id, created_at),
    CONSTRAINT fk_moderation_actions_moderator
        FOREIGN KEY (moderator_user_id) REFERENCES users (id) ON DELETE SET NULL,
    CONSTRAINT chk_moderation_actions_type
        CHECK (target_type IN ('POST', 'COMMENT', 'REVIEW', 'USER')),
    CONSTRAINT chk_moderation_actions_decision
        CHECK (decision IN ('KEEP', 'REMOVE'))
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- Additive release preparation migration. Safe to apply more than once.
ALTER TABLE community_post_reports ADD COLUMN IF NOT EXISTS details VARCHAR(500) NOT NULL DEFAULT '' AFTER reason;
ALTER TABLE community_comment_reports ADD COLUMN IF NOT EXISTS details VARCHAR(500) NOT NULL DEFAULT '' AFTER reason;
ALTER TABLE community_user_reports ADD COLUMN IF NOT EXISTS details VARCHAR(500) NOT NULL DEFAULT '' AFTER reason;
ALTER TABLE review_reports ADD COLUMN IF NOT EXISTS details VARCHAR(500) NOT NULL DEFAULT '' AFTER reason;

CREATE TABLE IF NOT EXISTS community_write_events (
    id           BIGINT       NOT NULL AUTO_INCREMENT,
    user_id      BIGINT       NOT NULL,
    action       VARCHAR(24)  NOT NULL,
    content_hash CHAR(64)     NULL,
    created_at   DATETIME(6)  NOT NULL,
    PRIMARY KEY (id),
    INDEX idx_community_write_user_action_created (user_id, action, created_at),
    INDEX idx_community_write_duplicate (user_id, action, content_hash, created_at),
    INDEX idx_community_write_cleanup (created_at),
    CONSTRAINT fk_community_write_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
