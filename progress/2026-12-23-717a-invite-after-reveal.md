# #717 Q1-717a 초대 말풍선 본문 시즌 상태별 (frontend-dev, 2026-12-23)

## 한 일
- 본문 셋(열린×공개 전 / 열린×공개 후 / 닫힌)과 말하는 이 줄(주인 닉네임 있음·없음)을 `features/yard/invite-text.ts` `inviteText` 한 함수로. 문구는 `messages.ts`.
- 공개 전·후는 마당 그림을 고르는 `revealed`(routes/i/[code]) 하나에서 온다. 그림과 본문을 따로 계산하지 않는다. 서버 신호·타이머·테스트 환경 감지 없음.
- 공개 후 마당 `RevealedYard`도 초대 말풍선을 그린다(`CenterBubble` `'invite'`, 누를 때까지, 닫으면 `seen:invite-{코드}`).
- `inviteDue`(bubbles.ts): `entryBubble`과 공개 후 진입이 같이 쓴다. 뜨는 진입에는 첫 진입 안내·둘러보기 없음.
- CI `--list` 목록과 `tests/rules/ci-steps.test.ts`에 `invite-after-reveal/bubble-body.e2e.ts`. `web-client.md` 3-5 적용 줄.

## 결정
- 공개 후 진입에서 초대 말풍선이 둘러보기(`tour-after`)보다 먼저다(한 진입에 말풍선 하나).
- 가짜 API(`src/mocks/seasons.ts`)는 이미 `owner_nickname`을 준다. 바꾸지 않았다.

## 남은 일 / 막힌 것
- 없음. 인수 테스트는 고치지 않았다(`git diff 681d22fc -- web/tests/acceptance/` 비어 있음).

## 다음 시작점
- `web/src/lib/features/yard/invite-text.ts`, `web/src/routes/i/[code]/+page.svelte`(`enter`, `inviteLines`, `closeCenter`)

## QA 반려와 고침
- 반려: 공개 후 마당(`RevealedYard`)의 말하는 이 줄이 본문 모양이었다(system.md 55·59: --t-label, --tx-meta).
- 고침: 글 덩어리를 `features/yard/InviteBubbleText.svelte` 한 부품으로 모아 `Yard`·`RevealedYard`가 같이 쓴다(스타일 한 곳).
- QA(12-23, qa-reviewer) 다시 검수: 통과. 반려 둘 풀림: 말하는 이 줄을 InviteBubbleText.svelte 한 부품으로(공개 전·후 700·14px·tx-meta 같음), 닫은 뒤 같은 진입 첫 진입 안내 시험 강화(뮤턴트 M7b 이제 잡힘). 인수 테스트는 3b674ec8(test-designer) 뒤 불변. lint·check 0, vitest 1229, e2e chromium-390(invite-after-reveal·yard-tour·flow-01) 528 통과 1 건너뜀. webkit은 CI.
