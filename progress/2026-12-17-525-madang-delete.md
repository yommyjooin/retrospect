# 2026-12-17 — 마당 내 답 읽기에 [지우기]와 기념품이 빠지는 지우기 줄 (#525)

- **한 일**:
  - planner: `docs/design/flows/03-answer.md` "내 답 읽기의 [지우기]" 절(자리, 확인 창, 분기표, 지운 뒤, 실패와 경계, 절대 일어나지 않는다, 문구 자리 W1–W8, C-525a–c). 커밋 5db96c2.
  - content-writer: `docs/content/my-answer-read-edit-copy.md` "#525 마당 내 답 지우기". 한마디 문장은 기존 한 줄을 바꾼 한 줄(C-525b). PM이 `azit-tab-copy.md` 10절과 flows 03 줄 순서를 맞췄다. 커밋 d9591dd.
  - test-designer: `web/tests/acceptance/madang-delete/`(flow, window-lines, failures, same-window, fixtures). 다이어리 C-525a·404 문장 테스트 포함. ci.yml 목록·`ci-steps.test.ts`. 커밋 1823f8e.
  - frontend-dev: 공용 판정 `features/diary/delete-judge.svelte.ts`(`DeleteJudge`), `AnswerMenuLazy`, `features/diary/index.ts`로 `DeleteWindow`·`AnswerMenu`·`DeleteJudge`·`deleteDiaryAnswer` 내보내기, `PaperWriter` `menu` 자리, `routes/i/[code]/+page.svelte` 조립, 다이어리 `SeasonPage`는 한 줄 계산만 `DeleteJudge`로. 커밋 21f90b6, c3562a0.
  - PM: WebKit CI 작업에 `madang-delete/flow.e2e.ts`. features.json `web-madang-answer-delete`(passes false).
- **결정**:
  - Q3-525a 자리: 추천 P2(머리 [고치기] 옆 ⋯ → 메뉴 "지우기")로 만들었다. 대표 확인 전. #525에 질문, `needs-owner`.
  - Q3-525b 한마디 판정이 끝나야 보낸다(추천 B). 대표 확인 전. 같은 질문.
  - PM 판단(#525 댓글): `GET /answers/{id}/comments`의 `404`는 "한마디 없음"이다(보관·지운 질문, 지운 시즌의 답은 늘 404). 판정 실패는 5xx·끊김·20초뿐. 다시 판정해 한 줄이 바뀌면 보내지 않고 한 번 더 누르게 한다. 지운 뒤 링크 시즌의 내 사람은 남는다.
  - C-525a: 다이어리 지우기 확인 창도 공개 후 한마디 판정을 한다(Q11-169e B 승인 조건). 이 작업에서 함께 고쳤다. 다이어리 `answerGone`은 "이 답은 이제 없어요"로 맞췄다.
  - 부품은 옮기지 않았다. `DeleteWindow`가 있는 `features/diary`에 공용 판정을 두고, `answer`는 `diary`를 import하지 않는다(조립은 route).
- **검사(frontend-dev)**: lint 통과, check 0/0, vitest 940 통과, chromium-390 e2e(madang-delete + diary + azit-tab/keepsake-line + my-answer) 451 통과 2 skip. webkit-390은 이 기기에서 기준선(1823f8e)도 실패해(openSheet 시간 초과) 돌리지 못했다 → CI WebKit 작업으로 본다.
- **남은 일**:
  - 대표 답: Q3-525a, Q3-525b.
  - 다른 flows 제안(planner): 11절 확인 표에 Q3-525b 규칙과 "마당 내 답 읽기"를, 07절 한마디 경계 표에 "마당 내 답 읽기"를 더한다. `requirements/diary.md` 15줄(C-525c). `mobile-a4.md`에 12-17 #525 원문.
- **막힌 것**: 로컬 webkit 환경.
- **다음 시작점**: QA 결과를 이 파일에 보탠다. 그 뒤 초안 PR.
