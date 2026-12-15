# 2026-12-15 — 다이어리 닫힌 시즌 나만 보는 답 저장·질문 보관 거절 (#385)

- **한 일**:
  - 인수 테스트(test-designer, `7e11e5b`): 새 파일 `web/tests/acceptance/diary/closed-save.e2e.ts`(20개). `fake-api.ts`의 `PATCH`를 #353 검사 순서 표대로 바꿨다(⑤ → ⑤a → ⑤b). `helpers.ts`에 `TOAST_QUESTION_GONE`을 더했다. README "#360 모호한 점" 1·3을 풀었다.
  - 구현(frontend-dev, `ba1b29a`): `model.ts` `rowsOf`는 닫힌 시즌이라도 보이는 질문의 나만 보는 답에 "고치기"를 준다. 닫힌 시즌의 보이는 답에는 여전히 없다. `REFUSALS`에 `question_archived`·`question_deleted`를 더했다. 동작 시트에서 받으면 시트를 닫고 토스트 "이 질문은 이제 없어요." + 다시 불러오기를 한다. 글쓰기에서 받으면 글쓰기와 글을 남기고 같은 문장을 토스트로 보인다(flows 03 90줄). 모의 API `web/src/mocks/answers.ts` `PATCH`를 #353 순서로 맞췄다. CI 목록(`ci.yml`, `tests/rules/ci-steps.test.ts`)에 `closed-save`를 더했다. `docs/engineering/frontend.md` 101줄을 고쳤다.
- **결정**: 글쓰기에서 받은 질문 없어짐 거절은 flows 03 90줄("글은 입력칸에 남긴다")을 따른다. 시안 4-14는 동작 시트만 그렸다(PM 판단 12-15).
- **검증**: `npm run lint && npm run check && npm run test` 통과(790개). diary 인수 테스트 chromium-390·360 `250 passed`. `git diff 7e11e5b -- web/tests/acceptance/` 비어 있음.
- **남은 일**: 후속 #397(닫힌 시즌 글쓰기의 "다시 남기기" 링크 숨김, 글쓰기 거절 뒤 목록 다시 불러오기). 용어집 `docs/domain/glossary.md` 26줄 "닫힌 시즌" 행의 "#353이 계약을 바꾸기 전까지는 막는다"를 PM이 고친다(제안).
- **QA(qa-reviewer, 12-15)**: 통과. 반증 (a)~(d) 모두 찾지 못함. 수동 뮤테이션 7개 중 5개가 잡히고 M6(#360부터 있던 틈: 글쓰기에서 받은 `season_closed`·`season_deleted`·`404`), M7(글쓰기 위 확인 시트의 `question_deleted`, 시안이 정하지 않음)이 살아남았다. 둘은 #397에 적었다. 권고 반영: 모의 API ⑤b 조건(`0bb435d`), 인수 테스트 README 지난 문장(`455d142`). 390·360 화면 스크린샷 확인, 48px·13px 지킴.
- **막힌 것**: 없음.
- **다음 시작점**: 대표 머지 승인 대기. features.json `diary` `passes: true` 가능(QA). `web/src/lib/features/diary/model.ts` `rowsOf`, `DiaryScreen.svelte`.
