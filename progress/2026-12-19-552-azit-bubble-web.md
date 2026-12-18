# 2026-12-19 — 아지트 주인 말풍선 화면 (#552)

서버 단계는 `2026-12-18-552-azit-bubble.md`(PR #575)다. 이 노트는 화면 단계다. 브랜치 `feat/552-azit-bubble-web`.

- **한 일**:
  - 문서: 시안 42b6512(designer), 문구 16ccb8c(content-writer, copy 7·8절), 명세 66bf479(planner, flows 11·12, requirements), features.json 030df91(PM).
  - 인수 테스트(test-designer): `web/tests/acceptance/azit-bubble/` 21dca15·d1c4c5a·50419b2. 기존 아지트 가짜 응답에 `bubbles: []` 9049696. 명세와 어긋난 두 건 고침 ba02704(delete-line 앞 줄 이름, azit-tab room의 쓰기 안내 단추 예외).
  - 구현(frontend-dev): 모의 API 0cdd624, 화면 3c3297a(`SpeechBubble.svelte`, `BubbleSheet.svelte`, `bubble-text.ts`, `bubble-flag.ts`, 계정 삭제 줄), 문서 21fb7b3, ≡ 끌기·길게 누르기 22a041b.
  - CI 목록(PM): 3a0fe5b. azit-bubble 일곱 파일을 pw-list 검사에, WebKit job에 `sheet`·`save`.
- **결정**:
  - 대표 12-18 원문: "1. 차례대로 말풍선에서 보여주는건? 2. 3개 3. 계속 돌게 4. 지워지는 것에 리스트를 보여주는거야? 이것도 보여줄 가치가 있거나 꼭 해야한다면 해"
  - PM 판단(12-19, 뒤집을 수 있음):
    - 숨김 스위치는 상수 `AZIT_BUBBLE_ENABLED`(`web/src/lib/features/azit/bubble-flag.ts`) 하나다. 데모 빌드에서만 `localStorage['dev:azit-bubble']='off'`로 숨김 판이 된다. 운영 `build/`에 이 문자열이 없다(frontend-dev 확인).
    - 빈 아지트의 두 안내는 ① 쓰기 안내 → ② 기념품 안내 순서다. 두 안내는 모양이 같다. 움직임 줄이기면 ①에서 멈춘다. 기념품이 있으면 ①만 보인다.
    - 남의 방에서 말풍선을 누르면 다음 말풍선이 보인다. 누른 뒤에는 저절로 돌지 않는다.
    - 409 `nickname_required`가 오면 시트를 닫고 방을 다시 부른다(flows를 따름). copy 4절의 "닉네임을 먼저 정해 주세요."는 쓰지 않는다.
    - 명세의 "다이어리" 축은 없다. 기념품은 `GET /me/azit`에서 온다.
  - 숨김 판에서는 계정 삭제 목록에 "아지트 말풍선" 줄이 없다(planner 판단).
- **남은 일**:
  - QA(qa-reviewer) → 초안 PR(`Closes #552`, `acceptance-change` 라벨) → ready → CI. PR이 `ci.yml`을 바꾸므로 대표가 머지한다.
  - 정리할 문서 (PM·planner):
    - flows 11 "다이어리" 축을 지운다.
    - copy 4절의 409 문장을 정리한다.
    - contracts/azits.md "지우기"의 "대표 확인 기다림"을 "정함 12-18"로 고친다(명확화).
    - 용어집에 "아지트 말풍선"·"안내 말풍선"·"쓰기 안내"·"기념품 안내"를 넣는다.
    - AGENTS.md web 줄에 #552를 넣는다.
  - 실기기(iOS)에서 터치 끌기·길게 누르기를 확인한다(12/24 실기기 #372·#441과 함께).
  - 남의 방 숨은 글의 머리말("{닉네임}이 걸어 둔 말")은 copy에 문구가 없어 넣지 않았다.
  - WCAG 2.2.2: 끝없이 돌지만 멈춤 단추가 없다. 멈추는 길은 움직임 줄이기와 (남의 방에서) 누르기뿐이다. 1/8 뒤에 볼 후보다.
  - 12-22 판단: 늦으면 `AZIT_BUBBLE_ENABLED = false`로 낸다.
- **막힌 것**: 없음.
- **다음 시작점**: `web/src/lib/features/azit/BubbleSheet.svelte`, `web/tests/acceptance/azit-bubble/README.md`. 숨김 판으로 기존 테스트 돌리기: `npx playwright test -c tests/acceptance/azit-bubble/hidden.config.ts tests/acceptance/azit-tab tests/acceptance/azit-visit tests/acceptance/azit-layout --project=chromium-390`.
