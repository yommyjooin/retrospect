# 2026-12-15 — 다이어리·시즌 탭에 질문 상태와 닫힌 시즌 보이기 (#360)

- **한 일**:
  - 흐름·시안 확인: 네 경우 모두 시안에 있다(diary-more 3-1 표시 셋, 3-4 "닫힘", 3-5 "지운 시즌", 4-5·4-6·4-7 동작 시트, flow-14 "닫힘" 점선 칩). 빠진 것은 Q-322a 규칙뿐이었다.
  - Q-322a(12-14 대표, 원문 "추천대로")를 흐름 11(29줄), 요구사항 diary.md(124줄), 시안 메모 diary-more.md(121줄)에 적었다(39cfb7c). HTML 시안은 고치지 않았다(모양이 같다). 그래서 design-check는 돌리지 않았다.
  - features.json: `diary`에 단계 둘, `web-season-tab`에 단계 하나를 보탰다. `web-season-tab`은 QA 전까지 `passes: false`로 내렸다.
  - 인수 테스트(test-designer, d9b3e55): `diary/question-state.e2e.ts`(38개), `flow-14/closed.e2e.ts`(9개). 기존 `fake-api.ts`·`helpers.ts`·README·CI 목록을 넓혔다 → PR에 `acceptance-change` 라벨 필요.
  - 구현(frontend-dev, 6b694a6·fe686f9): `diary/model.ts`(`questionState`, `isClosed`, `rowsOf`, `isLastVisible`, `seasonTag`, `questionStateTag`, `season_closed` 거절), `AnswerCard`·`DiaryScreen`, 시즌 탭 `list.ts`·`SeasonTab.svelte`(닫힘 칩, aria-label), 모의 API `answers.ts`(`is_closed`, 실제 `question_state`)·`seasons.ts`(`joinedSeasons()` `closed`, `J01N-BBBB` 닫힘).
  - 검증(frontend-dev 보고): lint·check 0/0, vitest 786 통과, e2e diary+flow-14 chromium-390·360 각 154 통과. `git diff d9b3e55 -- web/tests/acceptance/` 빈 결과.
- **결정**:
  - 닫힌 시즌의 나만 보는 답 "저장"(시안 4-13, Q-322c)은 만들지 않았다. #353 전까지 answers 계약 ⑤a가 `409 season_closed`다(diary 계약 133줄).
  - 보이는 답 = `question_state` visible + `is_private` false(diary 계약 129줄). 보관·지운 질문 답은 마지막 보이는 답 판정에서 세지 않는다.
- **남은 일**: QA(qa-reviewer). 통과하면 초안 PR → ready. 후속: #353 뒤 닫힌 시즌 나만 보는 답 "저장" 줄, 질문이 연 채로 보관·지워질 때 거절 코드(4-14 "이 질문은 이제 없어요."), 토스트 "이 시즌은 닫혔어요." 문구 content-writer 확인.
- **막힌 것**: 없음.
- **다음 시작점**: `web/src/lib/features/diary/model.ts`의 `rowsOf`, `web/tests/acceptance/diary/README.md` "#360 모호한 점".

## QA 결과 (2026-12-15)

- qa-reviewer 판정: **통과**. 반증 다섯 가지 모두 찾지 못했다. lint·check 0/0, vitest 786 통과, e2e diary+flow-14 chromium-390 154 통과(37.4s), chromium-360 154 통과(47.0s). 뮤테이션 10개 중 9개 잡힘. 모의 `joinedSeasons().closed` 고정 뮤테이션만 살아남음(모의 데이터 테스트 없음 → #386).
- 390·360 스크린샷 확인: 지운 + 닫힌 묶음에 "지운 시즌"만, 표시 줄바꿈 넘침 없음, 닫힘 칩 점선.
- features.json `web-season-tab` → `passes: true`(QA 권고). `diary`는 #281 조건이 남아 그대로 `false`.
- 후속 이슈: #385(#353 뒤 닫힌 시즌 나만 보는 답 "저장", 질문 보관 거절 4-14), #386(모의 API 테스트, 닫힘 칩 모양 designer 확인, 토스트 문구 content-writer).
- **다음 시작점**: PR 머지 승인 대기. 머지 뒤 #385는 #353 머지 후에 시작.
