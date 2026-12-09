# 2026-12-09 — 나만 보기를 계약 이름 is_private로, 연출 본 기록 웹 API 연결 (#190)

## QA 통과, PR (PM)

- **한 일**: qa-reviewer가 통과시켰다(chromium-390·360). 결과: flow-02 e2e 130, 전체 e2e 804, vitest 548, lint 0, check 0/0. 뮤테이션 넷을 넣었고 모두 잡혔다(넷째 `isPrivateAnswer` is_mine은 단위 테스트에서만 — 화면에서는 결과가 같은 뮤턴트). PR을 열었다.
- **결정**: 인수 테스트 변경(9370823)은 대표 확인이 필요하다. QA 의견: 계약과 맞고 약해진 기대가 없다. "계약 키만 보낸다"는 계약보다 엄격하지만, 옛 이름이 다시 섞이는 조용한 버그를 막는 유일한 장치라 정당하다.
- **남은 일**:
  - 흐름 01 가짜 API `AnswerItem`에 `is_private`를 넣어 계약 키 8개로 맞춘다(test-designer 후속).
  - 모의 reveal-seen이 혼자 시즌(`visibility: private`)에 404를 준다. 흐름 03 연출을 붙일 때 실제 서버 규칙과 다시 대조한다.
  - `has_new_answers` 계약(C-168b, #76).
- **막힌 것**: webkit-390은 이 환경에서 못 돌린다. CI에서 확인한다.
- **다음 시작점**: 흐름 03 ①(#201, 브랜치 `feat/201-flow-03-after-reveal`, 이 브랜치 위에 쌓음).

- **한 일**:
  - 요청 본문을 계약(#181) 이름으로: 나만 보기 `{"is_private": true}`, 다시 남기기 `{"body", "is_private": false}`, 저장·고쳐 남기기 `{"body"}`. 두 키 밖의 키는 보내지 않는다(`web/src/lib/features/answer/hang.ts` `patchBodyOf`, 생성 타입 `AnswerPatchWire`).
  - `features/answer/pending-wire.ts`에는 `summary.has_new_answers`만 남겼다. `is_private` 읽기(`isPrivateAnswer`)는 `hang.ts`로 옮기고 `as`·`unknown`을 없앴다. 단위 테스트는 `hang.test.ts`(새)와 `pending-wire.test.ts`(has_new_answers만, 탭·작은따옴표로 되돌림).
  - 연출 본 기록: `web/src/lib/api/reveal-seen.ts` `recordRevealSeen(client, code)`(201·200 → `{ok: true, seenAt}`, 409 `not_revealed`·403 `not_participant`·401·404 → `{ok: false, reason}`, 그 밖 `failed`), `features/season` `markRevealSeen(code)`, `SeasonViewer.revealSeen`(요약 `viewer.reveal_seen`). 주인 마당(`ownerYard`)은 `revealSeen: false`.
  - `lib/api/wire.ts` 별칭: `AnswerPatchWire`, `SummaryViewerWire`, `RevealSeenResultWire`.
  - 모의(`web/src/mocks/`): PATCH는 `is_private`(다른 키 무시), `POST /invites/{code}/reveal-seen`, 주인 요약 `viewer.reveal_seen`, 참여자의 첫 요약 `has_new_answers: false`(#179 QA 권고 1).
  - 문서: `docs/engineering/frontend.md`(머리, 37행 임시 이름, 모의 상태 줄, 연출 본 기록 줄, 흐름 02 줄), `docs/architecture/web-client-rules.md` 156행.
- **결정**:
  - 모의의 새 답 반짝임은 "처음 들어오면 false, 앞 요약에서 60초가 지난 요약만 true". 손으로 돌 때 마당을 떠났다 1분 뒤 들어오면 반짝임을 볼 수 있다. 해낸 뒤 다시 받는 요약은 대개 60초 안이라 false. 반짝임은 `Yard` onMount에서만 켜진다.
  - 호출 함수는 세션을 모르는 `lib/api`에 두고(클라이언트를 받음), 세션 클라이언트로 부르는 래퍼는 `features/season`에 뒀다(요약 `loadViewer`와 같은 자리).
  - `isPrivateAnswer`는 `is_private === true`일 때만 참이다. 흐름 01 인수 테스트 가짜 API(`web/tests/acceptance/flow-01/fake-api.ts`)의 `AnswerItem`에 `is_private` 키가 없어, 그대로 읽으면 `undefined`가 화면 모델에 들어가 질문 줄이 "쓰기"로 보였다(chromium-360 `login-hang` 45행, `privacy` 92행 실패). 인수 테스트는 고치지 않고 화면 쪽을 키 없음에 견디게 했다. 가짜 API를 계약 키 8개로 맞출지는 test-designer 몫.
  - 레포에 prettier 설정이 없다. `pending-wire.test.ts`는 다른 `web/src` 파일과 같은 탭·작은따옴표로 되돌렸다.
- **남은 일**: 흐름 03 연출 화면이 `markRevealSeen`·`SeasonViewer.revealSeen`을 쓴다. `has_new_answers` 계약(C-168b). CI `playwright test --list` 목록에 flow-02 파일 더하기(PM, flow-02 README).
- **막힌 것**: 없음.
- **다음 시작점**: `web/src/lib/features/season/invite.ts`(`markRevealSeen`), `web/src/lib/api/reveal-seen.ts`.
