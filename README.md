<p align="center">
  <img src="mobile/assets/ui/brand/header-mark.png" alt="엪모북 아이콘" width="72" />
</p>

<h1 align="center">엪모북</h1>

<p align="center">FC Mobile 선수 정보 · 스쿼드 · 커뮤니티</p>

<p align="center">
  <a href="docs/DEVELOPMENT.md">개발 시작</a> ·
  <a href="docs/ARCHITECTURE.md">구조</a> ·
  <a href="docs/DATABASE.md">데이터베이스</a>
</p>

## 서비스

선수 카드를 검색하고 비교하며, 스쿼드를 구성하고 이용자들과 의견을 나누는 Android 앱입니다.

- **선수 정보** — 조건 검색, 카드별 능력치·가격, 선수 비교와 한줄평
- **스쿼드** — 포메이션·선수 배치, 저장과 공유
- **커뮤니티** — 게시글·댓글·선수 투표, 신고와 사용자 차단
- **편의 도구** — 진화 시뮬레이션, 수수료 계산, 프라임 교환 정보, 쿠폰

문의해보았으나 출시는 불가하다고 합니다. 필요하신 분들은 빌드하셔서 사용해보시길 바랍니다.

## 저장소 안내

| 경로 | 역할 |
|---|---|
| [`mobile/`](mobile/) | Expo SDK 57 · React Native · TypeScript 앱 |
| [`backend/`](backend/) | Java 17 · Spring Boot 4.1 · MariaDB REST API |
| [`scripts/`](scripts/) | 공식 데이터·이미지 수집 |
| [`docs/`](docs/) | [개발 시작](docs/DEVELOPMENT.md) · [구조](docs/ARCHITECTURE.md) · [데이터베이스](docs/DATABASE.md) |

환경변수 실제 값, 서명키, DB, 게임 데이터와 빌드 산출물은 포함하지 않습니다.

---

엪모북은 EA 또는 NEXON의 공식 서비스가 아닙니다. 게임 데이터·이미지·폰트의 권리는 각 권리자에게 있으며, 저장소에 포함되었다는 이유로 재배포 권한이 부여되지는 않습니다.
