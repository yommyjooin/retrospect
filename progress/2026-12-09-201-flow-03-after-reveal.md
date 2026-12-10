# 2026-12-09 — 흐름 03 ① 공개 후 마당·읽기 시트·공개 후 쓰기·함께하지 않은 사람 (#201)

## 12-10 오전 (PM, 대표 결정 반영) — QA 통과, ready

- **한 일**:
  - origin/main 합침(#189·#183·#223·#217·#216·#218·#222 머지 뒤). 카카오 복귀 처리와 공개 후 읽기 시트를 둘 다 살렸다.
  - 제안 1: `read-sheet.e2e.ts` 답 시드를 230개로 늘렸다. 페이지 넘김이 3번 일어난다(`afffc59`).
  - 제안 2: `features.json`에 `web-flow-03-after-reveal`을 더했다(`passes` false).
  - 제안 3: `ci.yml` 목록과 `ci-steps.test.ts`에 flow-02·03을 더했다.
  - 제안 4: 모의 요약에 `ornament_roster`를 더했다. 공개 전 시즌은 `null`이다.
  - 검사: lint·check 0, unit 679, acceptance 228, e2e chromium-360·390 1342 통과. qa-reviewer 통과.
- **결정**: 제안 5(sheet 빠른 끌기)는 #220에서 따로 한다(대표 12-10).
- **남은 일**: 아래 12-10 이어받기 절의 "남은 일" 중 M11·모의 `ornament_roster`·`features.json`·`ci.yml`은 끝났다. 나머지(16명 이상 자름 ④, 기기 시계 ③)는 그대로다. 머지는 하지 않는다. 그다음 ② 넘겨보기.
- **다음 시작점**: 대표가 "머지해"를 하면 머지. 그 뒤 ②(`AnswerFlip`).

## 12-10 이어받기 결과 (PM) — ① 끝, PR

- **한 일**:
  - origin/main 합침(`183eb00`, #204 is_private 머지분). 충돌 6개는 모두 이 브랜치 쪽(`ornament_roster`·`isRevealedAt`)으로 풀었다.
  - frontend-dev가 실패 4개를 고쳤다(`f2d6085`):
    - 이름표 누름 TypeError: `sel = null`이 `picked`를 먼저 지웠다. 그 오류로 "링크를 찾지 못했어요"가 떴다(실패 2·3).
    - 함께하지 않은 사람: 장식 말풍선이 열린 채 트리를 누르면 닫으면서 시트도 연다(실패 1).
    - 주인 머리 ← 이름을 "시즌 목록으로"로 바꿨다(실패 4, 흐름 04 주인 머리도 같은 이름).
  - 문서: `574894c`(frontend.md, web-client-scene.md), QA 반려 뒤 web-client.md 3-4·3-5와 이 노트.
  - 검사:
    - flow-03 e2e: chromium-390 96, chromium-360 96 통과.
    - lint 0, check 970 파일 0/0, vitest 587(flow-03 인수 Vitest 24 포함).
    - `git diff e4ab982 -- web/tests/acceptance/`는 비어 있다.
    - 전체 e2e(390+360): 994 통과, 2 실패. 실패는 `ui/sheet.e2e.ts` 빠른 끌기뿐이다(아래 "막힌 것").
  - qa-reviewer 1차는 문서 3곳 때문에 반려했고, 고친 뒤 2차 결과는 PR 본문에 있다. 손 뮤테이션은 12개 중 8개가 잡혔다. 살아남은 넷은 반려 사유가 아니다:
    - M2: 키보드에서만 타는 분기.
    - M3: `read.ts`의 남의 나만 보는 답 필터. 겹 방어다.
    - M7: README가 보지 않기로 한 자리 문구.
    - M11: 답 목록 페이지 넘김을 테스트가 일으키지 못한다. 답 60개가 `limit=100` 한 페이지에 다 들어온다.
- **결정**:
  - 마당 모양은 기기 시계, 답 본문은 서버가 정한다(web-client.md 3-4).
  - 공개 후 첫 진입 안내 키는 `seen:hint-revealed-{코드}`다.
- **남은 일**:
  - acceptance-change 제안(대표 승인 필요): `read-sheet.e2e.ts:207` 시드를 100개 넘게, 또는 가짜 API 한 페이지 행 수를 줄인다(M11).
  - 모의 API(`src/mocks/seasons.ts`)에 `ornament_roster`가 없다. dev 모의 모드에서 읽는 사람의 공개 후 마당에 장식이 0개다.
  - `features.json`에 흐름 03 ① 항목 넣기(PM 공용 파일).
  - CI의 "인수 테스트가 playwright 대상에 있는지" 목록(`ci.yml` 345–358)에 flow-02·03 넣기.
  - `seatOrder(...).slice(0, 15)`는 16명 이상이면 말없이 자른다. ④에서 다룬다.
  - 기기 시계가 어긋날 때 서버 신호와 함께 보는 것은 ③에서 다룬다.
- **막힌 것**:
  - `tests/acceptance/ui/sheet.e2e.ts` 빠른 끌기(:65·:71)가 이 머신에서 흔들린다(load average 100 넘음). 시트 코드는 diff 밖이고, main(8323f79)에서도 같게 실패했다. 속도 판정 테스트라 부하에 약하다.
  - webkit은 CI에서 확인한다.
- **다음 시작점**: ② 넘겨보기(#201에서 /feature). 볼 파일 `web/src/lib/features/answer/ReadSheet.svelte`, `web/src/lib/features/yard/RevealedYard.svelte`.

## 12-09 이어받기 노트 (옛 기록)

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
