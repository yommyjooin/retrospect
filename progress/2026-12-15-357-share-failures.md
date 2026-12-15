# 2026-12-15 — 공유하기 실패 분기 정리 (#357)

- **한 일**:
  - 명세(c825ab9, a2dba71): flows 0-15 "공유 결과 표(#357)"에 결과 넷(`shared`·`cancelled`·`copied`·`failed`)과 두 입구(초대 시트 "공유하기", 주인 아닌 마당 머리)의 화면 동작을 적었다. 새 문장 `shareFailed`는 `docs/content/share-failed-copy.md`. `web-client.md` `share` 줄을 고쳤다.
  - 인수 테스트(99130f4): `flow-04/invite-share.e2e.ts` #357 블록, `flow-04/share-device.ts`(가짜 기기), `flow-02/head-share.e2e.ts`. 구현 전 19 실패, 틀린 구현 6개 모두 잡힘.
  - 구현(d791441): 복사 대체를 `web/src/lib/platform/clipboard.ts` 한 곳으로 옮기고 `season/copy.ts`는 다시 내보내기만 한다. 웹 공유 어댑터는 공유 창 없음·`AbortError`가 아닌 거절 뒤 그 함수로 복사한다. 초대 시트·머리는 공유 창이 열린 동안 다시 누름을 무시한다. 머리 `failed`는 마당 토스트 `shareFailed`. `InviteSheet.svelte:9` 들여쓰기. CI 목록에 `flow-02/head-share`.
- **결정**:
  - 거절(`NotAllowedError` 등) 뒤 복사를 한 번 한다(planner 추천 A). 실패해도 바로 `failed`(B)와 결과가 같아 잃는 것이 없다.
  - 열린 동안 다시 누름은 무시한다(planner 추천). 무시하지 않으면 `InvalidStateError`로 거짓 실패 토스트가 뜬다.
  - 주인 아닌 머리 `failed`는 마당 토스트(A)로 만든다. 대표 질문 ❓Q0-357a(A 토스트 / B 실패 때만 초대 시트, 추천 / C 늘 초대 시트)를 #357 댓글로 올리고 `needs-owner`를 붙였다. B·C로 정하면 후속 작업.
- **확인**: lint·check(0 오류)·vitest 782 통과. 인수 e2e chromium-390 36 통과(`invite-share`·`head-share`). 공유와 닿는 기존 flow-04·flow-02 파일 75 통과. `git diff 99130f4 -- web/tests/acceptance/` 비어 있음.
- **QA**: 통과(qa-reviewer, 새 컨텍스트). 뮤턴트 5개(복사 대체 뺌, AbortError 복사, 머리 failed 토스트 뺌, 머리·시트 잠금 뺌) 모두 잡힘. 390 폭 스크린샷 16경우(머리·시트·[함께한 사람]) 확인. 권고는 후속 #383.
- **남은 일**: ❓Q0-357a 대표 답. glossary에 "초대 시트"·"기기 공유 창" 넣기 제안(PM 몫). 앱 어댑터(`app.ts`) `share`는 범위 밖.
- **막힌 것**: 없음.
- **다음 시작점**: 대표 머지 승인. Q0-357a가 B면 `web/src/routes/i/[code]/+page.svelte` `invite()`와 `flow-02/head-share.e2e.ts` failed 테스트.
