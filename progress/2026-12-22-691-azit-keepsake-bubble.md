# 2026-12-22 — 아지트 안내 말풍선 한 번 재생·쓰기 안내 숨김·기념품 엽서 (#691 조각 D, frontend-dev)

- **한 일**:
  - 안내 말풍선 한 번 재생(`SpeechBubble`, `tone` guide): 나타날 때 0초. 흔들림은 CSS `animation-iteration-count: 2`(끝은 `animationend`), 글은 4초 뒤 한 번 바뀌어 마지막 글에 선다. 움직임 줄이기가 켜진 적이 있으면 재생하지 않고 꺼져도 다시 하지 않는다(`skipped`). 타이머는 명세의 4초 하나뿐이고 화면을 떠나면 정리된다. 말풍선은 `document.fonts.ready` 뒤에 보인다(WebKit에서 글꼴이 바뀌며 자리가 옮겨 가던 것).
  - 쓰기 안내 숨김: `bubble-hint.ts`(기기 키 `seen:azit-bubble-hint`, 있는지는 `keys('seen:')`). `MyAzit.closeSheet`가 저장된 목록이 빈 채 닫히면 그 화면에서 바로 숨기고 키를 적는다(적기 실패해도 이 화면은 숨김). `clearSceneKeys`가 로그아웃·계정 삭제 때 지운다. 401 닫힘은 `closeSheet`를 거치지 않아 키를 적지 않는다.
  - 멈춤 단추: 내 말풍선 여럿(`bubbles.length > 1`) × 움직임 줄이기 꺼짐일 때만. 두 단추는 도구 알약(바깥 48, 안쪽 `.pill` 36, 그림자 없음).
  - 기념품 카드: 받은 것은 `<button>` 하나("{이름}, 방에서 보기"), 알림 줄(`role=status`)은 단추 밖 형제로 카드 빈 줄 자리에 겹쳐 2초. 방 안 반짝은 `Room`의 `pulse`(0.8초, 누를 때마다 `{#key}`로 다시). 곧 올 것은 `div`.
  - 엽서 이름 줄·우표: 이름 표와 우표 색 공식은 `keepsake-names.ts` 한 곳. `Stamp.svelte`(점선 틀 + 면 + 그림 + 소인). 토큰 `--postage-N-face/-art`·`--postmark`를 `tokens.css`와 `design/current/a4-base.css`에 같이 넣었다. 도착 장면은 엽서 한 장(`ArrivalScene`).
  - 문서: `frontend.md`, `web-client.md` `/azit` 줄.
- **결정**: 케이크 기본 이름은 "{해} 기념품"(PM 판단). 카드 높이는 64(우표 칸 52×56)로 맞췄다: 360×740에서 두 번째 카드를 눌러도 목록이 스크롤되지 않아야 "카드 위치 그대로" 시험이 선다(시안은 72–80이었다). 같은 카드를 다시 눌러도 반짝이 다시 하도록 `{#key}`로 그림 묶음을 새로 만든다. 안내 말풍선은 `tone` guide면 늘 한 번 재생이라 `once` 속성을 따로 두지 않았다.
- **남은 일**: 반짝의 별·빛 모양은 designer 값이 아직 없어 임시다(`Room.svelte` `.pop`·`.spark`). 문구 "방 안에 놓여 있어요"·"{이름}, 방에서 보기"는 임시(content-writer). `docs/content/azit-tab-copy.md` 51줄의 옛 이름 서술은 content-writer 몫. 이름 표를 서버로 옮기는 #697.
- **막힌 것**: 없음.
- **다음 시작점**: `web/src/lib/features/azit/MyAzit.svelte`(카드·숨김), `SpeechBubble.svelte`(한 번 재생), `keepsake-names.ts`(이름 표).
