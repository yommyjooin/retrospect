# 2026-12-10 — 클라이언트 보고 `build`·`/_app/` 경로 좁히기 (#209)

- **한 일**:
  - 서버 `app/features/client_reports/api.py`: `_BUILD`를 세 모양(날짜+커밋, 커밋 해시, 13자리 밀리초)으로 좁혔다. `_APP_PATH`와 숫자 4개 검사로 남기는 `/_app/` 경로를 좁혔다. `fullmatch`만 쓴다.
  - OpenAPI `build` pattern을 같은 식으로 맞췄다(`_BUILD_PATTERN` 하나에서 만든다). 웹 `openapi.json`을 `npm run api:types`로 다시 만들었다.
  - 웹 `lib/api/report.ts`의 `BUILD_RE`를 세 모양으로 맞췄다.
  - 단위 테스트(`tests/unit/test_client_reports_internals.py`): 모양별 통과·거절, 줄바꿈, 21글자, `..`. 옛 `/_app/a.js` 기대값을 새 모양으로 고쳤다.
  - 문서: `overview.md`, `server/README.md` 예시. 인수 테스트는 건드리지 않았다.
- **결정**: (PM 기본값을 그대로 따랐다)
  - build는 세 모양만 남긴다. 그 밖은 `"unknown"`이다.
  - `/_app/` 이름 조각은 20글자까지다. 21글자 이상 토큰 모양(거르기 4)이 남지 않게 하려는 것이다.
  - 8글자 초대 코드 모양의 진짜 해시는 구별할 수 없어 남을 수 있다. 감수한다.
  - 정규식 look-ahead(`(?=[0-9]*[a-f])`)는 OpenAPI pattern에도 그대로 둔다(ECMA 정규식이 지원한다).
- **남은 일**:
  - 웹 `report.ts`의 주소 거르기(`/_app/` 판단, 101줄 근처)는 아직 `startsWith('/_app/')`다. 서버가 다시 거르므로 새는 값은 없다. 웹도 맞추려면 별도 작업이다(웹 단위 테스트 `report.test.ts`가 `/_app/x.js`를 기대한다).
  - `docs/design/mobile-a4.md` 23번(후속 이슈 예고)은 PM 소유라 그대로 뒀다.
- **막힌 것**: 없음.
- **다음 시작점**: QA 검수. `docs/architecture/contracts/client-reports.md` "build 모양"과 `server/app/features/client_reports/api.py`의 `_BUILD_PATTERN`, `_APP_PATH`를 비교한다.
