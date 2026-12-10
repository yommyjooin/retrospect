# 2026-12-10 — 시즌 관리 이름을 #172 계약에 맞추기 (#194)

- **한 일**: 공개일 바꾸기를 `PUT /seasons/{id}/reveal-at`, "누가"를 `PUT /seasons/{id}/visibility`로 바꿨다(생성 타입 `RevealAtBodyWire`·`VisibilityBodyWire`, `lib/api/wire.ts`). `SeasonDetail.transition_at` → `past_season_at`(계약). `manage-wire.ts`는 계약에 없는 ★ 이름(이름·전환일 `PATCH /seasons/{id}` `{title?, past_season_at?}`, 질문, close·reopen, DELETE, zone 등)만 남겼다. 모의(`src/mocks/seasons.ts`)도 같은 이름·순서로 맞췄다(`PATCH`에 `reveal_at`·`visibility`가 있으면 400 `invalid_body`, 지난 시즌 409 `season_past`, `contribute_closes_at` 계산, `POST /seasons` 잘못된 `visibility`·`question_set` 400, 기본 `question_set` `custom`). 지난 시즌에서 "시즌 이름" 줄은 값만(`manageRules.title = !passed`, Q10-14). 단위 테스트 `src/mocks/owner.test.ts`를 새 이름으로.
- **결정**: `GET /season-options`는 화면이 쓰지 않아(1단계 카드는 `question-sets.ts` 고정) 모의에 붙이지 않았다. `question_set === 'n_day_challenge'`는 화면 모델에서 세트 이름 없음(null)으로 둔다. 새 시즌 모의 기본 `question_set`은 계약대로 `custom`.
- **남은 일**: ★ 이름이 계약이 되면 생성 타입으로 옮기고 `manage-wire.ts`를 줄인다(이름·전환일 고치기, 질문 더하기, 닫기·지우기). 질문 구역(`zone`) 계약.
- **막힌 것**: 없음.
- **다음 시작점**: `web/src/lib/features/season/manage-wire.ts` 머리 주석의 ★ 목록.

## 12-10 QA (88356ca)

- **판정: 통과**(qa-reviewer). lint·check 0/0·vitest 551·build·acceptance 228. e2e Chromium 360·390 867 통과, 3 실패(`ui/sheet.e2e.ts:65·71`, main에서도 실패 → #220). 뮤테이션 3개 잡힘(PATCH로 되돌림, `transition_at` 읽기, 지난 시즌 이름 줄 버튼). 18414dc의 `manage.e2e.ts` 변경은 더 엄격해짐(`toEqual`, 키 하나, PATCH 0개).
- 권고(후속): ① 개발 모의 `src/mocks/seasons.ts` PUT 두 핸들러가 필드 없음·파싱 실패에 `invalid_body`를 냄 → 계약·서버는 `invalid_reveal_at`/`invalid_visibility`(가짜 API처럼 "객체 아니면 invalid_body"로) ② `season_revealed`·★`season_past` 화면 반응 인수 테스트 ③ ★ 관리 요청 계약 필요 ④ 전환일 하한: 화면 `> reveal`, 모의 `>= reveal + 1일`(Q9-1 경계 미정).
- **다음 시작점**: PR 머지 승인 대기(#217 다음).
