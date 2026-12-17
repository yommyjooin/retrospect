# 2026-12-17 — 한마디 문구·모양 확정, 401이면 웹 첫 주소, GET 실패와 쓰기 실패 줄 자리 (#485 #545 #546)

- **한 일**:
  - 명세(planner, `be0f5fc` `190d707`): flows 7에 새 소절 "한마디 요청 결과 (12-17 #546 #545)"를 더했다. 요청(GET·POST·DELETE·PATCH) × 응답마다 화면을 정한다. flows 11 남의 아지트 경계 표가 같은 규칙을 따른다. 쓰기 실패 오류 줄은 두 문서 모두 입력 줄 위다(Q7-19). "다시 보내기" 버튼은 없다. 다시 보내려면 "쓰기"를 다시 누른다.
  - 모양(designer, `66f32aa`): `docs/design/system.md` 8-5 "한마디 줄과 입력 줄". 429는 9-4 기다림 꼬리표(`role="status"`)다. `design/current/azit-room-1216.md` X-4와 V-1·V-2의 `own_answer` 문장을 12-17 계약에 맞췄다.
  - 문구(content-writer): 임시 문구는 그대로 확정했다. 새 문장은 두 개다. GET·POST 403·404는 "이 답의 한마디를 이제 볼 수도 쓸 수도 없어요."이고, 409 `nickname_required`는 "닉네임을 지으면 한마디를 쓸 수 있어요."다.
  - 인수 테스트(test-designer, `d3ec303`): `hanmadi/request-results.ts`가 같은 테스트를 넘겨보기와 아지트에 건다. 아지트에는 `azit-hanmadi/parity-results.e2e.ts`가 더 있다. 구현 전에는 202개 중 27개가 실패했다. 틀린 구현 3개(아지트만 401, 실패 줄 아래, 401을 일반 실패로)를 모두 잡았다. CI 목록 검사에 새 파일 3개를 더했다(`3f2480d`).
  - 구현(frontend-dev, `3dfc10f`): 부품 `CardComments`(`web/src/lib/features/answer/comments.svelte.ts`) 한 곳만 고쳤다. 상태 `gone`을 더했다. 401은 `CardComments.expire()`로 모인다. 모듈 변수 `leaving`이 있어 이동은 한 번만 한다. 이동은 `markLoggedOut()` 뒤 `goto('/', {replaceState})`다. 화면 파일(`AnswerFlip`, `SeasonView`)은 401을 따로 다루지 않는다.
  - 검증(frontend-dev 보고, PM이 로그 끝 확인): lint·svelte-check 0 오류, vitest 931개 통과. chromium-390에서 hanmadi·azit-hanmadi·flow-03·flow-03-flip·flow-03-reveal·azit-visit 472개가 모두 통과했다. `git diff d3ec303 -- web/tests/acceptance/`는 비어 있다.
- **결정**:
  - 원칙에 닿지 않는 문구 질문(Q7-485a A: 같은 상태는 같은 문장, Q7-485b)과 429 모양(9-4를 따름)은 PM이 판단했다.
  - 401 뒤에는 시즌 탭으로 간다. 한마디 화면으로 돌아오지 않는다. 쓴 글은 기기에 남기지 않는다(planner 판단. 기기에 남기면 다른 계정이 그 글을 본다).
  - `docs/design/flows/00-common-states.md` 225행의 "content-writer 확인 #485"를 "확인함"으로 고쳤다(PM, 표기만).
- **남은 일**:
  - ❓Q7-546a(#546 댓글, needs-owner): 403·404 뒤 보이는 답 본문을 어떻게 할지. 기본값은 추천 A(본문을 그대로 둔다)로 구현했다. B·C로 정하면 flows 7 표와 테스트 a를 고친다.
  - planner가 찾은 flows 11 부딪침 4개: "끄면" 줄, "V가 그 시즌을 떠남", "⏳ #495", nickname_required 입력 줄(hanmadi 모호한 점 14). 후속 이슈로 남긴다.
  - qa-reviewer 검수.
- **QA 1차(반려)**: 동작 오류는 없다. 두 화면이 다르게 동작하는 경우도 없다. 사유는 셋이다. ① system.md 8-5 "지금 코드" 칸이 구현 전 상태다. ② `CommentThread.svelte` 4행 머리 주석이 낡았다(확인 시트는 `CommentDeleteSheet`가 연다). ③ POST `409 not_revealed`와 `nickname_required`의 문장을 확인하는 테스트가 없다(뮤턴트 M4·M6 생존). 권고 가운데 늦게 닿는 401이 새 로그인을 끊는 경우, `expire()`가 쓴 글·한마디를 비우지 않는 점은 #545 범위라 같이 고친다. `leaving`이 없어도 SvelteKit이 겹친 이동을 합친다(M1 생존).
- **막힌 것**: 없음.
- **다음 시작점**: `web/src/lib/features/answer/comments.svelte.ts`(`expire`, `gone`), 테스트 `web/tests/acceptance/hanmadi/request-results.ts`.
