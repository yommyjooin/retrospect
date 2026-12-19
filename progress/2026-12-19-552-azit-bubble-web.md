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
    - ~~빈 아지트의 두 안내는 ① 쓰기 안내 → ② 기념품 안내 순서다. 움직임 줄이기면 ①에서 멈춘다.~~ 대표 12-19로 바뀜: "기념품 안내 먼저 하고 쓰기 안내 하도록". 지금은 ① 기념품 안내 → ② 쓰기 안내이고, 움직임 줄이기면 기념품 안내에서 멈춘다. 두 안내는 모양이 같다. 기념품이 있으면 쓰기 안내만 보인다.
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

## QA (qa-reviewer, 12-19, 6d8139d)

- 판정: 반려 1건(머지 뒤 CI). 화면·모의 API·테스트는 통과.
  - 막는 것: origin/main 05ccd44(#577 #572)의 `web/tests/rules/ci-steps.test.ts`가 WebKit 경로 목록을 정확히 비교한다. 이 브랜치(3a0fe5b)가 `azit-bubble/save.e2e.ts`·`sheet.e2e.ts`를 WebKit job에 더해, main과 합친 트리에서 그 테스트가 실패한다(`expected [22] to deeply equal [20]`). 고칠 것(PM): main으로 rebase하고 ci-steps의 WebKit 기대 목록에 두 파일을 더한다. 그 뒤 `npx vitest run tests/rules/ci-steps.test.ts`만 다시 본다.
- 검사: lint 0, `npm run check` 0 오류, vitest 88파일 1034 통과, Playwright(azit-bubble·azit-tab·azit-visit·azit-layout·azit-hanmadi·account-delete·madang-delete × chromium-390·360·webkit-390) 1900 통과 56 건너뜀, 숨김 판 설정(`hidden.config.ts`, chromium-390) 277 통과. `AZIT_BUBBLE_ENABLED=false`로 바꾼 빌드: check·lint 0, azit-tab·azit-visit·azit-layout·account-delete·hidden 통과, delete-line 4개만 실패(보통 판 테스트라 예상대로).
- 인수 테스트: 구현 커밋 4개는 `web/tests/acceptance/`를 건드리지 않았다. 9049696(`bubbles: []`)·ba02704(앞 줄 "내가 남긴 답", 쓰기 안내 단추 하나 예외)는 명세와 맞고 단언을 약하게 하지 않는다(쓰기 안내가 있는지는 mine.e2e가 본다).
- 모의 API·계약·서버: 키 모양, 검사 순서(401 → 409 → invalid_body → invalid_bubble → 200), 오류 코드가 같다.
- 수동 뮤테이션 6개: 5개 잡힘(남의 방 고치기 단추, 움직임 줄이기 무시, 숨김 키 무시, UTF-16 셈, 저장 순서 뒤집기). 살아남음 1개: 시트가 열린 동안 멈추지 않음(시트가 방을 가려 보이지 않고, 닫으면 첫 글로 돌아가는 것은 잡힘).
- ≡ 끌기·길게 누르기(chromium 직접 확인): ≡ 끌기, ≡ 두 번 누르기, 같은 ≡ 다시 누르기(취소), 시트 밖에서 놓기(취소), 마우스·터치 길게 누르기가 모두 된다. 빠르게 밀면 시트가 스크롤된다(칸 위·12/20 줄 위). 길게 눌러 끄는 동안에는 스크롤되지 않는다. WebKit은 다른 작업 폴더의 Playwright와 겹쳐 시간 초과라 확인하지 못했다.
- 권고(막지 않음):
  - 모의 `deleteAccount`와 다른 번호 로그인이 `state.bubbles`를 비우지 않는다(`web/src/mocks/account.ts`, `auth.ts`). 지운 계정의 말풍선이 데모에서 다시 보인다.
  - 12-22에 숨김 판으로 내면 보통 판 인수 테스트(mine·visit·sheet·save·principles·delete-line)가 CI에서 실패한다. 스위치를 바꿀 때 함께 할 일을 정해 둔다.
  - 길게 누르기 자리는 12/20 줄(높이 약 18px)뿐이다. 터치가 위쪽에 닿으면 입력칸으로 간다. 실기기에서 확인한다.
  - 20자에서 칸 가운데에 쓰면 그 글자가 들어가고 끝 글자가 빠진다(`fitBubble`). 커서도 끝으로 간다.
  - 연필 배지가 한 줄 말풍선의 끝 글자에 조금 겹친다(390·1280). 색 `#fff3c2`·`#f5c842`·`#fff9e0`을 토큰 대신 그대로 쓴다.
- features.json `azit-bubble`: 여섯 단계가 테스트로 덮인다. rebase 뒤 CI가 통과하면 `passes: true`를 권고한다.

## QA 2차 (qa-reviewer, 12-19, 58de2f1..4e210d9)

- 판정: 통과. 1차 반려(머지 뒤 ci-steps)가 풀렸다.
- 검사(merge 95d6569 뒤): lint 0, `npm run check` 0 오류, vitest 88파일 1043 통과(ci-steps 17 통과), Playwright azit-bubble·azit-layout chromium-390 통과(QA 임시 spec 4개 포함 228 통과).
- 인수 테스트: `git log --no-merges ba02704..HEAD -- web/tests/acceptance/`에는 05ccd44(main)만 있다. 97af04c는 `tests/rules/ci-steps.test.ts`의 WebKit 기대 목록에 두 파일만 더했다.
- 4e210d9 직접 확인(임시 spec, 커밋 안 함):
  - 20자 칸 가운데에 글자를 쓰면 받지 않는다. 값과 커서(5)가 그대로다. 한 글자 지운 뒤 쓰면 그 자리에 들어가고 커서가 그 뒤에 있다.
  - 붙여 넣기(`insertFromPaste`)는 앞 20자, 20/20. 한 번에 여러 글자(`insertText` 25자)도 앞 20자다.
  - 배지 여백: 390 스크린샷에서 끝 글자와 배지가 겹치지 않는다(한 줄 말, 꽉 찬 말).
  - 모의 계정 삭제·번호 로그인·카카오 로그인이 `state.bubbles`를 비운다(코드 확인).
- WebKit: 이 맥에서는 판단할 수 없다. 브랜치의 sheet·save(webkit-390) 41개와 바꾸지 않은 origin/main 05ccd44의 azit-tab/tabs·face-change/nickname-same 6개가 똑같이 "html intercepts pointer events" 시간 초과로 실패한다. 1차(6d8139d)에서는 같은 맥에서 WebKit이 모두 통과했다. 환경 문제로 보고 CI WebKit job에 넘긴다.
- features.json `azit-bubble`: CI(WebKit job 포함)가 통과하면 `passes: true`를 권고한다.
- 남은 권고는 #592·#593.

## QA 3차 (qa-reviewer, 12-19, edb0bae..6a2058c)

- 판정: 반려 1건(이 노트). 구현·테스트·문서 넷은 통과.
  - 막는 것: 이 노트 "결정" 절 14줄 "빈 아지트의 두 안내는 ① 쓰기 안내 → ② 기념품 안내 순서다. … 움직임 줄이기면 ①에서 멈춘다"가 지금 구현(① 기념품 안내 → ② 쓰기 안내, 기념품 안내에서 멈춤)과 다르다. 고칠 것(PM): 그 줄을 취소선으로 두고 대표 12-19 원문을 붙인다(flows 11·requirements와 같은 방식).
- 인수 테스트(c4e50a2): 단언이 약해지지 않았다. `expectFirstShown`은 후보 글이 처음 보이는 때를 기다려 그 글 하나인지 바로 본다(5초 안에 아무것도 안 보이면 실패). 사본으로 옛 순서(`[writeGuide, bubble]`)를 넣으면 mine.e2e 5개·save.e2e 1개, 모두 6개가 실패한다(r3-mut-oldorder.txt). 되돌렸다.
- 구현 커밋 6a2058c는 `web/tests/acceptance/`를 건드리지 않았다(`git diff c4e50a2 -- web/tests/acceptance/` 빈 값).
- 문서 넷(flows 11, requirements/azit.md, copy 7절, 시안 .md)과 구현이 같다: ① 기념품 안내 → ② 쓰기 안내, 움직임 줄이기면 기념품 안내에서 멈춤, 비운 뒤 기념품 안내부터, 누르면 쓰기 시트, 단추 이름 "말풍선 쓰기". 옛 순서는 취소선이나 "바뀌었다"는 기록으로만 남았다.
- 검사: lint 0, `npm run check` 0 오류, vitest 88파일 1043 통과, Playwright azit-bubble·azit-tab·azit-layout chromium-390 313 통과 4 건너뜀. WebKit: 이번에는 이 맥에서 돈다. azit-bubble mine·save·sheet webkit-390 66 통과.
- 끝없이 도는 말풍선을 멈추는 길(쓰기 시트 열기 말고, 지금 구현에서 실제로 되는 것만):
  - 내 방(내 말풍선 여럿, 빈 아지트 안내): 기기의 움직임 줄이기 설정 하나뿐이다. 켜 두면 첫 말풍선 또는 기념품 안내에서 멈춘다. 탭이 가려진 동안은 세지 않지만 돌아오면 다시 돈다.
  - 남의 방: 움직임 줄이기, 그리고 말풍선을 마우스·손가락으로 누르기(다음 글로 바뀌고, 방을 다시 열 때까지 저절로 돌지 않는다). 키보드로는 누를 수 없다(그 단추는 `aria-hidden`, `tabindex=-1`). 화면 읽기는 숨은 글로 모든 말풍선을 한 번씩 읽고, 바뀌는 글은 읽지 않는다.
