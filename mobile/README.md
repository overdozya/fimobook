# 엪모북 Android

Expo SDK 57 · React Native · TypeScript · Expo Router

선수 정보, 스쿼드, 커뮤니티, 더보기의 네 탭으로 구성합니다.
데이터와 인증은 Spring REST API를 사용하며 네이티브 Google 로그인·광고·OTA 업데이트를 지원합니다.

| 문서 | 내용 |
|---|---|
| [개발 시작](../docs/DEVELOPMENT.md) | 설치, API 주소, 로컬 실행과 검사 |
| [구조](../docs/ARCHITECTURE.md) | 화면·기능·API 구성 |

앱 식별자는 `com.fimobook.app`, 버전은 `app.base.json`, 빌드 프로필은 `eas.example.json`을 복사한 `eas.json`에서 관리합니다.
실제 환경값은 `.env.local` 또는 EAS 환경에 보관합니다. `EXPO_PUBLIC_` 변수는 앱에 공개되는 값입니다.

SDK·Router 코드를 변경하기 전 [Expo 57 문서](https://docs.expo.dev/versions/v57.0.0/)를 확인합니다.
