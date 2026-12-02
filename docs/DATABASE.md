# MariaDB 데이터 모델

스키마 source of truth는
`backend/src/main/resources/db/schema-mariadb.sql`이다. MariaDB 11.2와
`utf8mb4_unicode_ci`를 기준으로 하며, 애플리케이션이 기록하는 관측시각은 UTC로 통일한다.

## 핵심 식별자

- `pid`: 실제 선수 고유 ID. 한 선수가 여러 카드를 가질 수 있다.
- `cid`: 카드 고유 ID. `players`의 Primary Key다.
- 리뷰와 스쿼드는 카드 `cid`를 참조한다.
- 스쿼드 저장 시 서로 다른 `cid`라도 같은 `pid`면 중복 선수로 차단한다.

## 선수 데이터 구조

### 선수와 카드

| 테이블 | 키 | 역할 |
|---|---|---|
| `player_profiles` | `pid` | 이름, 국적, 생일, 신체 정보 등 실제 선수 공통값 |
| `players` | `cid` | OVR, 포지션, 팀, 리그, 이미지 등 카드별 값 |

`players`에는 목록 검색과 정렬에 필요한 값을 일반 컬럼으로 둔다.

`player_profiles.body_type_raw`, `body_build`, `is_unique_body`는 FC Online 공식
`PlayerAbility` 응답의 체형 원문·기본 체격·고유 여부다. `body_type_source_spid`와
`body_type_checked_at`으로 어떤 공식 카드에서 언제 확인했는지 함께 보존한다.

- 이름: `player_name_kor`, `player_name_eng`
- 검색/필터: `overall_rating`, `primary_position`, `team_id`, `league_id`, `nationality_id`
- 이미지: `player_image_url`, `background_image_url`
- 상태: `is_tradeable`, `is_active`, `source_seen_at`
- 가격 cache: `price_checked_at`

사용자 카탈로그는 `is_active=true AND is_tradeable=true`인 카드만 기본 검색한다. 거래 불가
카드도 공식 원본 보존과 기존 참조 무결성을 위해 삭제하지 않는다.

상세 화면에서 카드와 함께 읽고 원본 호환이 필요한 묶음은 JSON으로도 보존한다.

- `stats_data`: 상세 능력치
- `prices_data`: `n8Price0`~`n8Price15` 호환 snapshot
- `traits_data`, `positions_data`, `play_styles_data`, `skills_data`
- `raw_data`: upstream 원본 전체

### 검색 필터와 이미지 메타데이터

| 기준 테이블 | 관계 테이블 | 용도 |
|---|---|---|
| `player_classes` | `card_classes` | 공식 클래스 필터와 카드의 다대다 관계 |
| `nations` | `players.nationality_id` | 국가명과 국기 URL |
| `leagues` | `players.league_id` | 리그명과 로고 URL |
| `teams` | `players.team_id` | 팀명과 로고 URL |
| - | `card_positions` | 주·잠재·부 포지션 검색 |
| `traits` | `card_traits` | 특성 검색과 아이콘 |
| `play_styles` | `card_play_styles` | 플레이스타일 검색과 아이콘 |
| `skills` | `card_skills` | 카드별 스킬과 레벨 |

공식 `ClassInfos` 필터는 서로 겹치며 전체 카드의 단일 시즌 값을 직접 제공하지 않는다.
따라서 `players.class_id` 같은 단일 컬럼은 사용하지 않고 `card_classes`만을 source of
truth로 사용한다.

### 가격

| 테이블 | 역할 |
|---|---|
| `card_prices_current` | `(cid, enhancement_level)`별 현재 가격 |
| `card_price_history` | 실제 가격이 바뀐 시점의 이력 |
| `data_sync_runs` | 전체 가격 갱신 실행 상태와 처리 건수 |
| `price_refresh_jobs` | 이전 상세 조회 기반 갱신용 호환 테이블(기본 미사용) |

상세 API는 DB 값을 즉시 반환하며 공식 서버 요청을 만들지 않는다. 매일 03:30과
15:30(KST)에 공식 거래 가능·기본 OVR 130 이상 목록을 한 worker로 순차 수집한다. 전체
reported count와 고유 `cid`가 일치할 때만 가격 16단계를 한 transaction으로 반영한다.
OVR 129 이하 카드의 기존 가격과 이력은 보존하지만 이후 갱신하지 않는다.

`GET /api/players/{cid}/price-history?level=0`은 선택한 진화 단계의 최근 변경 이력과 현재
가격을 시간순으로 반환한다. 조회 범위는 최근 30일이며 하루에 여러 번 바뀐 경우 그날의
마지막 가격만 표시한다. 30일 시작 직전 값은 시작점으로, `card_prices_current`는 마지막
점으로 포함한다. 앱의 가격 그래프는 이 실제 기록만 사용한다.

`card_price_history` 원본 변경 이력의 보관 기간은 90일이다. 매일 04:10(KST)에 10,000행
단위로 만료 데이터를 삭제하며, 기간 삭제용 `idx_card_price_history_observed` 인덱스를
사용한다.

전체 갱신의 실행 결과는 `data_sync_runs.sync_type = 'PRICE_FULL'`로 확인한다. 실패하거나
중단된 수집은 현재 가격에 부분 반영되지 않는다.

## 사용자 데이터

- `users`: 선택적 이메일·비밀번호 해시, 표시 이름, 관리자 여부, 커뮤니티 제한 만료 시각
- `user_identities`: 소셜 로그인 공급자 subject와 내부 사용자 연결
- `auth_refresh_tokens`: 원문을 저장하지 않는 SHA-256 Refresh Token 해시와 만료·폐기 시각
- `reviews`: 사용자와 카드 `cid`에 연결된 별점·한줄평. `(user_id, cid)`가 UNIQUE
- `review_reactions`: 리뷰별 사용자 좋아요·싫어요. `(review_id, user_id)`가 PK
- `squads`: 사용자별 1~4번 저장 슬롯, 이름과 포메이션
- `squad_players`: 스쿼드 슬롯과 카드 `cid`, 진화 단계, 공식 훈련 단계(0~10), 스킬부스트·플레이스타일 설정
- `community_posts`, `community_comments`, `community_post_reactions`: 게시글·댓글·추천
- `community_*_reports`, `review_reports`: 대상별 중복 불가능 신고와 처리 상태
- `community_user_blocks`: 사용자 차단 관계
- `terms_acceptances`: 동의한 커뮤니티 정책 버전과 시각
- `moderation_actions`: 관리자 유지·삭제 판정과 처리자 감사 기록
- `community_post_bookmarks`: 사용자별 게시글 북마크. `(post_id, user_id)`가 PK
- `community_post_squad_players`: 게시글에 첨부된 스쿼드의 슬롯·`cid`·진화·훈련·스킬·플레이스타일 snapshot
- `community_polls`, `community_poll_options`, `community_poll_votes`: 두 선수 선택지와 1인 1표 투표
- `player_engagement_hourly`: 카드별 검색 선택·상세 조회를 UTC 시간 단위로 집계한 인기 신호
- `coupons`: 관리자가 등록한 쿠폰 코드·설명·만료 시각과 노출 상태

유저 랭킹은 별도 점수 테이블을 두지 않고 게시글·댓글·후기·받은 공감에서 프로필 XP와
동일한 공식으로 계산한다. 따라서 콘텐츠가 삭제되면 랭킹도 실제 활동에 맞춰 자동 반영된다.

커뮤니티 게시글 카테고리는 `FREE`, `INFO`, `QUESTION`, `REAL` 네 가지다.
전체와 인기는 별도 저장 카테고리가 아니라 이 게시글들을 최신순 또는 참여 점수순으로
조회하는 포럼이다. 스쿼드 첨부 여부는 게시판 카테고리와 분리해 저장한다.

인기 선수는 최근 24시간의 검색 선택과 상세 조회에 시간 감쇠를 적용해 계산한다. 원문
검색어와 사용자 식별 정보는 저장하지 않으며, 시간 단위 집계는 30일 뒤 삭제한다.

사용자 삭제 시 해당 리뷰·스쿼드·게시글·댓글·투표는 cascade 삭제된다. 스쿼드와 게시글에서 참조 중인 카드는
임의 삭제하지 않고, 공식 snapshot에서 사라진 카드는 `is_active=false`로 비활성화한다.

## 스키마 적용

신규 Docker volume은 Compose가 스키마를 자동 적용한다.

```sh
docker compose up -d
docker compose ps
```

기존 개발 DB에는 다음 명령으로 additive schema와 명시된 호환 정리를 다시 적용한다.

```sh
docker exec -i fimobook-mariadb \
  mariadb -ufimobook -pfimobook-local fimobook \
  < backend/src/main/resources/db/schema-mariadb.sql
```

## 공식 snapshot 수집 및 적재

프로젝트 루트에서:

```sh
python3 scripts/collect_fcmobile.py \
  --output-dir data/fcmobile/snapshots/20260813-official \
  --delay-seconds 0.5
```

페이지는 원자적으로 저장되며 같은 명령을 다시 실행하면 이미 받은 페이지를 건너뛴다.
수집 도중 `manifest.json`은 `state=COLLECTING`, `complete=false`다. 전체 건수와 고유
`cid`가 일치한 뒤에만 `state=COMPLETE`, `complete=true`가 된다.

신규 클래스만 반영할 때는 이전 클래스 메타데이터와 현재 Init 결과의 차이를 확인하고
`--class-id`를 지정한다. 이 모드는 무필터 전수 검색 없이 `CLASS_INCREMENTAL` snapshot을
생성한다.

```sh
python3 scripts/collect_fcmobile.py \
  --output-dir data/fcmobile/snapshots/20260828-champions26 \
  --class-id PROGRAM_FCK_CMP26 \
  --delay-seconds 0.75
```

완성된 snapshot을 적재한다.

```sh
cd backend
./gradlew bootRun \
  --args="--fimo.players.import-enabled=true --fimo.players.import-path=../data/fcmobile/snapshots/20260813-official/cards.json --spring.main.web-application-type=none"
```

Importer는 `cid` 기준 upsert다. 완성 manifest의 `reportedCardCount`, `uniqueCardCount`,
실제 `cards.json` 길이가 일치하지 않으면 완성 snapshot으로 처리하지 않는다. 전체 import가
끝난 뒤에만 이전 source에서 사라진 카드를 비활성화한다. 각 카드의
`sourceObservedAt`보다 DB 가격의 `observed_at`이 더 최신이면 수집 목록의 오래된 가격으로
되돌리지 않는다.

`CLASS_INCREMENTAL` import는 source에 없는 카드를 비활성화하지 않으며, 중복되는 카드의
기존 `card_classes` 관계를 보존한 채 새 클래스 관계만 추가한다.

## 공식 FC Online 체형 수집

먼저 20명 검수 표본을 수집한다.

```sh
python3 scripts/collect_fconline_body_types.py
```

전체 `pid`는 다음처럼 제한된 병렬 요청으로 수집한다.

```sh
python3 scripts/collect_fconline_body_types.py \
  --all --workers 16 --requests-per-second 20
```

동일 FC Online 인물의 여러 시즌은 먼저 하나로 묶고, 이름과 공식 생년월일이 일치한
결과만 `matched`로 기록한다. 성공한 HTML은 `data/fconline/body-types/raw`에서 재사용하므로
중단 후 같은 명령을 실행해도 다시 요청하지 않는다. 결과 JSON과 SQL은 로컬 산출물이며
Git에 포함하지 않는다. 생성된 SQL은 자동 적용되지 않는다.

## DBeaver 연결

| 항목 | 값 |
|---|---|
| Host | `localhost` |
| Port | `3306` |
| Database | `fimobook` |
| Username | `fimobook` |
| Password | `fimobook-local` |

## 확인 SQL

```sql
SHOW TABLES;

SELECT COUNT(*) AS total_cards,
       SUM(is_active) AS active_cards,
       COUNT(DISTINCT pid) AS real_players
FROM players;

SELECT cid, pid, player_name_kor, overall_rating, primary_position,
       is_tradeable, price_checked_at
FROM players
WHERE player_name_kor LIKE '%크루이프%'
ORDER BY overall_rating DESC;

SELECT *
FROM players
WHERE cid = 22901979;

SELECT enhancement_level, price, observed_at, changed_at
FROM card_prices_current
WHERE cid = 22901979
ORDER BY enhancement_level;

SELECT pc.class_id, pc.class_name
FROM card_classes cc
JOIN player_classes pc ON pc.class_id = cc.class_id
WHERE cc.cid = 22901979;

SELECT status, reported_count, processed_count, updated_count,
       error_message, started_at, completed_at
FROM data_sync_runs
WHERE sync_type = 'PRICE_FULL'
ORDER BY started_at DESC;
```

실제 DB 연결 테스트:

```sh
cd backend
FIMO_DB_TEST=true ./gradlew clean test
```


## 2026-10-12 출시 준비 스키마

- `community_post_reports`, `community_comment_reports`, `community_user_reports`,
  `review_reports`: `details VARCHAR(500) NOT NULL DEFAULT ''` 추가. 사유 선택과 별도 설명을 저장한다.
- `community_write_events`: 계정, POST/COMMENT/REVIEW/REVIEW_EDIT/REPORT, SHA-256 내용 해시,
  UTC `DATETIME(6)` 작성 시각. 계정/행동/시각·동일 내용·청소 인덱스, users FK `ON DELETE CASCADE`.
- 사용자 행 `FOR UPDATE`로 동시 작성 제한을 직렬화하고 콘텐츠 저장 트랜잭션 안에서 기록한다.
  실패 시 기록도 롤백한다. 24시간이 지난 이벤트를 시간마다 제거한다.
- 신고는 사용자와 대상 행을 잠그고 기존 신고를 덮어쓰지 않는다. 5번째 신고의 숨김 처리와
  미처리 신고 수를 같은 트랜잭션에서 계산한다.
- 운영용 `007-community-release-prep.sql`과 source schema를 일치시켰다.
  새 스키마·기존 스키마·마이그레이션 반복 적용을 격리 MariaDB 11.2에서 확인했다.

운영 적용은 백업/복원 확인 → migration → 새 backend 순서다. 롤백할 때 추가 테이블과 컬럼을
DROP하지 않고 이전 backend로 돌아간다. 운영 사용자 데이터는 이번 검증에 사용하지 않았다.
