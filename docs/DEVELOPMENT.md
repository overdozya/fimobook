# 개발 시작

[← 엪모북](../README.md)

## 준비

Node.js 22.18 이상, JDK 17 이상(Java toolchain 17), Docker Compose, Python 3를 사용합니다.

```sh
git clone https://github.com/overdozya/fimobook.git
cd fimobook
docker compose up -d
```

신규 로컬 DB는 `schema-mariadb.sql`로 초기화합니다. 기존 DB의 스키마 적용과 선수 데이터 적재는
[DB 문서](DATABASE.md)를 참고합니다. 저장소에는 운영 DB나 선수 원본 데이터가 없으므로,
빈 DB에서는 선수 검색 결과가 비어 있습니다. 기본 개발 주소는 `localhost:3306/fimobook`입니다.

## API

스킬·프라임 규칙 데이터는 저장소에 없습니다. 서버가 시작할 때 읽으므로 먼저 루트에서 생성합니다.

```sh
python3 scripts/extract_fcmobile_rules.py
python3 scripts/collect_prime_exchange_rules.py \
  --output backend/src/main/resources/data/prime-exchange-rules.json
```

```sh
cd backend
FIMO_PRICE_REFRESH_ENABLED=false ./gradlew bootRun
```

API는 `http://localhost:8080`에서 실행합니다. 개발 중 자동 가격 수집은 꺼두고 필요한 작업만 명시적으로 실행합니다.
Google 로그인 설정 등은 [`backend/.env.example`](../backend/.env.example)을 참고해 셸 환경변수로 주입합니다.
Spring은 이 예제 파일을 자동으로 읽지 않습니다. 운영 비밀값을 로컬 예제로 복사하지 않습니다.

## Android 앱

별도 터미널에서:

```sh
cd mobile
npm ci
cp .env.example .env.local
npm start
```

`EXPO_PUBLIC_API_URL`은 실행 위치에 맞게 지정합니다.

| 실행 위치 | API 주소 |
|---|---|
| Android 에뮬레이터 | `http://10.0.2.2:8080` |
| 같은 Wi-Fi의 Android 실기기 | `http://<개발 PC의 LAN IP>:8080` |
| 로컬 웹 | `http://localhost:8080` |

Google 로그인과 AdMob은 네이티브 모듈이므로 Expo Go만으로 최종 동작을 확인할 수 없습니다.
네이티브 빌드는 Android SDK를 준비한 뒤 `npm run android`, 배포용 APK는 `mobile/eas.example.json`을 `eas.json`으로 복사해 API 주소를 넣고 EAS Build를 사용합니다.
광고 없는 화면 개발에는 예제의 `EXPO_PUBLIC_ADS_ENABLED=false`를 유지합니다.

## 기본 검사

```sh
# mobile/
npm run typecheck
npm run lint
npm test
npx expo export --platform web
```

```sh
# backend/
./gradlew test bootJar
```

DB 통합 테스트는 별도 개발용 DB와 선수 fixture가 준비된 환경에서 `FIMO_DB_TEST=true ./gradlew test`로 실행합니다.
일반 CI는 이 데이터 의존 테스트를 생략하며 운영 DB에 접속하지 않습니다. 실제 Android 로그인·키보드·광고 동작은 기기에서 별도 확인합니다.
