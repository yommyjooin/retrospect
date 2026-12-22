# 2026-12-22 — 공개 후 마당·공개일 연출 사람 = summary.participants (#679)

- **한 일**: 웹이 서버가 보내지 않는 `summary.ornament_roster`를 읽던 것을 `summary.participants`로 바꿨다.
  - `loadViewer`(`features/season/invite.ts`)의 `ornamentRoster` 필드와 `pending-wire.ts`의 `summaryOrnamentRoster`·`OrnamentPerson`을 지웠다. 마당(`RevealedYard`)과 연출(`RevealStage`)은 `viewer.participants`를 받는다.
  - 방금 처음 남긴 사람의 연출(#411)은 `revealWithoutMe` 표시로 걸어오는 사람에서 나를 뺀다(서버 participants에는 이미 내가 있다). 그래서 안내·내 불빛이 없고 `reveal-once` 시험이 그대로 통과한다(reveal-spec 6-3).
  - 모의 API(`mocks/seasons.ts`) 요약에서 `ornament_roster` 세 곳을 뺐고, `mocks/ornament-roster.test.ts`와 `pending-wire.test.ts`의 해당 시험을 지웠다(`reveal-participants/server-shape.test.ts`가 대신 본다).
  - `ci.yml` `--list` 확인에 `reveal-participants`(yard-faces reveal-walk before-reveal)를 넣고 `tests/rules/ci-steps.test.ts`를 맞췄다.
  - 문서: `frontend.md`, `web-client.md` 3-3.
- **결정**: PM 기본(대표 답 대기): 마당 얼굴·연출 명단 = `participants`(공개 후 처음 답한 사람·답 없는 주인 포함). 공개 전은 `revealed`로 판단, 얼굴 없음. 답 없는 주인은 4·5단계가 있고, 방금 처음 남긴 사람은 없다.
- **남은 일**: `has_new_answers`는 서버에 없는 키인데 `pending-wire.ts`와 모의·흐름 02 가짜가 아직 쓴다(이슈로 따로 정한다). reveal-spec 1·6-3절, flows 06·07("공개 전 참여자만", 583줄 P10)을 planner가 맞춘다. 대표가 "공개 전 참여자만"으로 답하면 `reveal-participants/README.md`의 "바꾼 기존 시험"을 되돌린다.
- **막힌 것**: 없음.
- **다음 시작점**: `web/src/lib/features/season/invite.ts` `loadViewer`, `web/src/routes/i/[code]/+page.svelte`의 `revealWithoutMe`.

## QA 1차 반려 (12-22)

- 문제: 로그아웃 상태로 공개 후 마당에 온 공개 전 참여자가 남기기에서 로그인하면 `newcomer`(로그인 직전 canRead=false)가 켜져 `revealWithoutMe`도 켜졌다. 안내·내 불빛이 빠졌다(main에서는 나옴).
- 고침: 연출을 여는 조건(`newcomer`)은 그대로 두고, `revealWithoutMe`는 `refreshViewer` 뒤에 정한다. 주인이 아니고 이번 질문 말고 `viewer.answered`에 내 답이 없을 때만 켠다.

## QA 결과 (qa-reviewer, 12-22, 2회)

1차 반려: 로그아웃 상태로 남기기에서 로그인한 공개 전 참여자의 남긴 직후 연출에 4·5단계가 빠짐(origin/main에서는 나옴, 임시 탐침으로 확인). 2차 통과(07137707).
- 인수 테스트 diff 없음(2048c4bc·0c599e4e 이후). check·lint 통과, vitest 1163, e2e history-entries·reveal-participants·flow-03* chromium/webkit-390 598 통과, hanmadi/solo·madang-delete·closed-season·read-sheet-login chromium-390 통과(1차).
- 실제 서버 요약(pytest 임시 세계, 공개 전후 주인·참여자·외부인)이 `questions`·`participants`뿐이고 웹 가드(`extraKeys(SummaryResult)`)를 통과. 답 없는 주인 is_me 포함.
- 가드 뮤턴트(MSW·흐름 03 가짜에 키 추가)와 수동 뮤턴트 6개(공개 전 얼굴, revealWithoutMe 끔, 빈 명단, is_me 무시, answered 검사 빼기, 이번 질문 제외 빼기) 모두 잡힘.
- 남은 것: 로그인해서 남기는 답 없는 주인 시험 없음(test-designer), 나만 보는 답만 있던 사람의 4·5단계(planner, #684), 서버 문서의 ornament_rosters 설명(deploy.md 301, privacy-policy-facts.md 54, reveal-job.md), has_new_answers(#682), 대표 답(공개 후 처음 답한 사람·답 없는 주인 얼굴 — PM 기본 보이게).
