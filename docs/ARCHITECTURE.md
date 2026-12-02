# 프로젝트 구조

[← 엪모북](../README.md)

```text
Android 앱 / Expo 웹
        │ HTTPS
        ▼
리버스 프록시 → Spring REST API → MariaDB
                │
                └─ 수집된 이미지 파일

공식 데이터 → 수집·검증 → snapshot/import 또는 가격 갱신
```

## 클라이언트

| 위치 | 책임 |
|---|---|
| `mobile/src/app/` | Expo Router 화면과 이동 |
| `mobile/src/features/` | 인증·선수·스쿼드·리뷰·커뮤니티·광고 기능 |
| `mobile/src/components/` | 카드, 입력·확인 UI, 광고 배치 등 공통 표현 |
| `mobile/src/services/` | API 주소, 요청과 공통 오류 처리 |
| `mobile/assets/` | 앱에서 직접 사용하는 아이콘·폰트·UI 이미지 |

Android가 출시 대상입니다. 사용자에게 보이는 이름은 **엪모북**이며 기존 설치 앱과의 연속성을 위해
패키지, Expo slug, API의 `fimobook` 식별자는 유지합니다. 사용자 랭킹은 제공하지 않고 레벨은 유지합니다.

## 서버와 데이터

단일 Spring Boot 애플리케이션에서 JDBC로 MariaDB에 접근합니다. 클라이언트는 DB와 공식 게임 서버에 직접 접속하지 않습니다.

- `pid`: 실제 선수. 스쿼드 내 같은 선수를 중복 등록하지 않는 기준입니다.
- `cid`: 시즌·클래스별 카드. 상세 화면·가격·리뷰의 기준입니다.
- 스키마 원본: [`schema-mariadb.sql`](../backend/src/main/resources/db/schema-mariadb.sql)

선수 상세는 DB만 조회합니다. 가격 수집은 거래 가능·기본 OVR 130 이상 카드를 대상으로
03:30·15:30(Asia/Seoul)에 순차 실행하며, 전체 결과를 검증한 뒤 한 트랜잭션으로 반영합니다.
이미지는 DB BLOB에 넣지 않고 파일로 보관하며 API가 사용 가능한 자산 URL을 반환합니다.

## 인증과 커뮤니티

Google ID Token은 서버에서 검증합니다. 앱 세션은 JWT와 회전형 refresh token을 사용하며
네이티브 토큰은 SecureStore에 보관합니다. 출시 프로필의 이메일·비밀번호 레거시 로그인은 비활성화되어 있습니다.

글·댓글·후기·투표의 쓰기 권한과 작성 간격은 서버에서 검사합니다. 신고, 임시 숨김, 관리자 판정,
사용자 차단, 닉네임 필터와 계정 삭제를 지원합니다.

## 광고와 업데이트

광고는 Android 네이티브 모듈에 연결합니다. 하단 배너와 게시글 본문 아래 사각형 광고가 있으며
선수 세부 검색 화면에는 하단 배너를 표시하지 않습니다. 환경 플래그로 광고를 제어합니다.

EAS Update는 채널과 runtime이 일치하는 설치 앱에 적용합니다. 네이티브 변경은 새 빌드가 필요합니다.
