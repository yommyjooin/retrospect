# #766 초대 글·질문 (서버 절: #768)

## 서버 (backend-dev, 12-25)

한 일
- `server/app/content/question_sets.json`의 `year_end` 질문을 계약 표(`seasons.md` `GET /season-options`)의 12개로 바꿨다. 문장은 계약 표에서 정규식으로 뽑아 JSON과 같은지 비교했다(같음). 구역은 1–5번 `past`, 6–8번 `present`, 9–12번 `future`. `reveal_question`과 다른 세트는 그대로.
- `server/app/features/seasons/api.py`: `_SET_QUESTIONS_MAX`를 10에서 `service._BEFORE_REVEAL_MAX`(30, `POST /seasons`의 공개 전 질문 상한)로 바꿨다. 같은 값을 두 곳에 두지 않는다.
- 단위 시험: `test_zone_interval_internals.py`의 구역 기대값(5·3·4)과 "넘치는 세트" 사례(11개 → 31개)를 고쳤다. `server/README.md`의 "질문 10개 이하"를 30개로 고쳤다.

결정
- DB·마이그레이션·OpenAPI 모양 변경 없음(데이터 파일과 상수만).

검사: ruff, format, mypy, 단위(`test_zone_interval_internals`, `test_season_settings_internals`, `test_openapi`), 인수(`test_season_options.py`) 통과. 전체는 CI.

## 웹 (frontend-dev)

- **한 일(웹)**: ① 초대 시트의 공유가 늘 `{text, url}`만 보낸다. `season/share.ts`의 `card` 인자와 `ShareInput.files`·웹 어댑터의 파일 길(`platform/types.ts`, `platform/web/share.ts`와 그 단위 시험)을 없앴다. `saveImage`는 그대로. ② 공유 글은 `owner-messages.ts` `inviteShareText(nickname, title, dateLine)`(대표 12-25): "{닉네임}님의 회고 초대장이 도착했어요.\n‘{시즌 이름}’, {날짜 줄}." 날짜 줄은 엽서의 `cardPlan().dateLine`이고 공개 뒤(`showDate` 거짓)는 날짜 줄 없음. 닫힌 시즌은 `shareText` 그대로. 카드 상태와 상관없이 같은 글. 옛 `cardShareText` 삭제. 단위 시험 `owner-messages.test.ts`. 시트 머리 주석을 지금 동작으로 고침. ③ #768: `mocks/seasons.ts` `/season-options`의 `year_end`를 계약 표의 12개로(구역은 서버 `question_sets.json`과 같음). 시즌 만들기의 질문 상한은 이미 30(`create.ts` `QUESTION_MAX`)이라 코드 변경 없음. 390 폭 2단계에서 12개가 넘치지 않고(가로 넘침 0) 아래 "다음" 단추가 고정이다. 스크린샷 `/private/tmp/claude-501/s/721626561564/scratchpad/766-step2-390.png`.
- **검사**: check·lint·vitest 1418 통과. e2e는 td-737v2의 시험이 커밋된 뒤 돌린다(아직 안 돌림).
- **남은 일**: 인수 시험(td-737v2)이 `files` 공유를 보던 `invite-card/share`·`flow-04`를 새 동작으로 고친 뒤 invite-card·flow-04를 돌린다. `docs/design/flows/invite-card-737.md`의 "파일 공유" 줄(32, 143 등)은 planner 몫.

## QA (qa-737inv, 12-25)

- 판정: 통과(edda3b25). e2e 386개(chromium-390), vitest 1,418개, 서버 관련 시험 151개. 뮤테이션 웹 3개와 서버 5개를 잡음(상한 12는 7aca6d4c의 시험이 잡음). WebKit과 360 너비는 CI에서 본다.
- 남은 일: `InviteSheet.svelte`의 `card.file`과 `CARD_FILE` 주석 정리, 주석의 "질문 다듬기"(#737 안 A에서 같이), 계정 삭제 안내 글(#769, 대표 결정).
- `features.json` `invite-card`는 대표가 휴대폰에서 카카오톡으로 새 글을 보내 본 뒤 `true`로 바꾼다.
- 다음 시작점: 시즌 주인의 새 질문 목록(#737 안 A), `progress/2026-12-25-737-owner-question-list.md`.
