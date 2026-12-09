# 2026-12-09 — 흐름 03 ① 공개 후 마당·읽기 시트·공개 후 쓰기·함께하지 않은 사람 (#201)

> 이어받는 세션용(PM, 12-09). frontend-dev가 사용 한도로 구현 중에 멈췄다. 이 노트만 읽고 이어서 할 수 있게 적었다.

- **한 일**:
  - 대표 결정 12-09(#201 댓글): 흐름 03은 PR 4개로 나눈다.
    - ① 공개 후 마당(15명 이하)·읽기 시트·공개 후 쓰기와 나만 보기·함께하지 않은 사람 ← **이 노트**
    - ② 넘겨보기
    - ③ 연출·다시 보기
    - ④ 16–30명·31명 이상(❓Q7-170a 뒤)
  - 얼굴 장식 명단(C-63)은 계약 전이라 임시 이름 `summary.ornament_roster: [{nickname, icon, is_me}]`(공개 전 `null`)로 모의한다(#76에 공유).
  - 인수 테스트(test-designer): `b1e1a3b`·`7640f38`·`e4ab982`, `web/tests/acceptance/flow-03/`. e2e 96개, Vitest 24개. README에 공개 이름 표, 해석, 모호한 점이 있다. PM 판단은 #201 댓글.
  - 구현 첫 커밋(frontend-dev): `8279722`. 들어간 것:
    - `features/yard/RevealedYard.svelte`·`YardTop.svelte`·`ornaments.ts`
    - `features/answer/ReadSheet.svelte`·`read.ts`, `pending-wire.ts`(`ornament_roster`)
    - `scene/layout/ornaments.ts`
    - `routes/i/[code]/+page.svelte` 조립
    - `git diff e4ab982 -- web/tests/acceptance/`는 비어 있다.
- **결정**: 하늘(넘김 3)과 한마디(넘김 5)는 뺀다. Q6-11은 하늘을 만들 때 적용한다. ①은 `viewer.reveal_seen`이 false여도 마당을 그대로 보인다(연출은 ③).
- **남은 일** (①):
  1. 마지막 flow-03 e2e 기록(chromium-390, 커밋 시점 근처): **92 통과, 4 실패**.
     - `outsider.e2e.ts:370` `outsider_screens_hold_no_answer_body_of_others`: 읽기 시트 dialog(`[함께한 사람]` 칸이 있는 dialog)를 찾지 못함.
     - `yard.e2e.ts:211` `tapping_the_name_tag_enters_that_persons_answers`: 이름표를 누른 뒤 그 사람의 답 본문이 보이지 않음.
     - `yard.e2e.ts:221` `ornament_of_a_person_whose_answers_are_all_private_leads_to_no_answers_yet`: "아직 남겨 둔 답이 없어요"가 보이지 않음.
     - `yard.e2e.ts:247` `owner_yard_head_has_manage_next_to_share`: 주인 마당 머리에 "시즌 목록으로" 버튼이 없음.
  2. 멈추기 직전 frontend-dev가 "되돌린 파일에 고친 것을 다시 적용 중"이라고 남겼다. 커밋되지 않은 변경은 남아 있지 않다. 그러니 `8279722` 이후의 고침은 사라졌다고 보고, 위 4개부터 다시 확인한다.
  3. 4개를 고친 뒤 할 것:
     - chromium-360도 돌린다.
     - 전체 e2e(흐름 01·02·04 회귀)를 돌린다.
     - 문서: `docs/engineering/frontend.md`(구조, 임시 이름 `ornament_roster`, 모의 상태 `(#201)` 줄, 화면 흐름 03 ① 줄), `docs/architecture/web-client*.md`.
     - 이 노트에 결과를 보탠다.
  4. 그다음 qa-reviewer 검수 → PR(base는 `fix/190-private-contract-name`, #204가 머지되면 main).
- **막힌 것**:
  - frontend-dev 세션이 사용 한도로 끊김(12-09).
  - 서버 계약 #176이 필요한 것은 ①에서 테스트하지 않는다: 공개 후 마지막 보이는 답 막기, Q0-169f ↔ `answers.md` 404행.
- **다음 시작점**:
  - 브랜치 `feat/201-flow-03-after-reveal`(`fix/190-private-contract-name` = PR #204 위에 쌓음).
  - 첫 행동: `cd web && npm ci`, 그다음 아래를 돌려 4개 실패를 다시 본다.
    `PW_CHROMIUM_PATH=<크롬 경로> npx playwright test tests/acceptance/flow-03 --project=chromium-390`
    (Playwright 브라우저를 받을 수 있는 환경이면 `PW_CHROMIUM_PATH`는 필요 없다.)
  - 볼 파일: `web/src/routes/i/[code]/+page.svelte`(이름표 → 사람 답 자리, 주인 머리), `web/src/lib/features/yard/YardTop.svelte`, `web/src/lib/features/answer/ReadSheet.svelte`.
  - 구현은 frontend-dev, 인수 테스트는 고치지 않는다(`/feature` 3b 규칙).
