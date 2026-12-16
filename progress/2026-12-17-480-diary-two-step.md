# 2026-12-17 — 다이어리 두 단계·'⋯' 작은 메뉴, 아지트 명세·시안 (#480, #483 1번, #482)

- **한 일**:
  - 명세(planner): `docs/design/flows/11-azit-diary.md` 다이어리 두 단계·책장 보강·답 동작, 아지트 12/25 조각(방 아래 기념품 목록, 시즌 없는 방 말풍선 + 방 아래 두 버튼, 첫 책장 "가구", 도착 장면), 남의 아지트 M2 초안, 한마디 모음. `docs/product/requirements/diary.md`, `azit.md`.
  - 시안(designer): `design/current/diary-1216.*`(책장 A), `action-menu-1216.*`(① '⋯' 메뉴 M-1..M-4), `azit-room-1216.*`(a4-home 방 기준, 1–8차). 대표 비교 페이지: https://claude.ai/artifact/MCGjqmtHi44SsY693AVH1v (PNG는 커밋하지 않음).
  - 인수 테스트(test-designer): `web/tests/acceptance/diary/` two-step·bookshelf·action-menu 새 파일 + 기존 diary 테스트 새 구조로(a752d77, 7278fb8, de02eed). 표: `web/tests/acceptance/diary/README.md` "#480 #483 바꾼 테스트". acceptance-change.
  - 구현(frontend-dev): `/diary` 책장 목록, `/diary/[seasonId]` 시즌 안, Bits UI DropdownMenu '⋯' 메뉴, `ui/ConfirmWindow.svelte`, `features/diary/store.svelte.ts`, 시즌 안 덩어리 늦게 받기, MSW 모의 다이어리(#477), CI e2e 목록(…edc2930). 서버 `WEB_ROUTES`에 `/diary/[seasonId]`(2973b94).
  - 문서: `docs/engineering/frontend.md`(diary 줄, Bits UI 규칙), `docs/architecture/web-client.md` 경로 표(0f9a590).
- **결정**: 대표 결정은 #480 댓글과 flows 11 "정함" 표에 원문으로. 핵심: 다이어리 책장 1A, 답 개수 없음, 마당 가는 길 없음, '⋯' 옆 작은 메뉴(Bits UI는 이 메뉴만, 나머지 #496), 표지 색은 시즌 색 테마(내가 고르기 #491), 아래 탭 넷(아지트·다이어리·시즌·더보기, #489), 남의 아지트 12/25 "최대한 M2"(#501).
  - 공개일 줄 임시 문구 "12월 25일에 열려요"/"…열렸어요": 인수 테스트 원칙 검사(/개/)가 "공개"에 걸려서. 최종 문구는 content-writer.
  - 번들: bits-ui로 JS gzip +37.9KB, 시즌 안 덩어리로 늦게 받아 `/seasons`·`/more`에는 딸리지 않음.
- **남은 일**: QA(qa-reviewer). 한마디 표시(#481/PR #495 머지 뒤). 메뉴 꼬리(M-1 마름모) 안 그림. webkit-390 e2e는 CI에서. 서버 단위 테스트 중 진짜 DB가 필요한 것(136)은 be-480 세션에서 돌리지 못함 → QA가 전체 pytest.
- **막힌 것**: 없음.
- **다음 시작점**: QA 결과를 이 파일에 보탠다 → 초안 PR(Closes #480, #483 1번, 후속 #484 #489 #490 #491 #496 #501, acceptance-change 라벨). 아지트 구현은 #489(웹), #501(서버 M2), #490(1/8 저장).

## QA 1차 (12-17): 반려
- R1(반려 사유): 다이어리 저장소(`features/diary/store.svelte.ts`)가 로그아웃·계정 바뀜 때 비워지지 않는다. 다른 탭 logout → login(B) 뒤 뒤로 가기로 A의 시즌 안 화면(나만 보는 답 포함)이 서버 요청 없이 보인다. 같은 탭(/more 로그아웃·계정 삭제 → 로그인 → 뒤로 두 번)도 같은 길. 고칠 것: `onLogout`(그리고 `onLogin`)에서 `diary.reset()`. 인수 테스트 먼저(test-designer).
- R2(후속): webkit-390 `action-menu.e2e.ts:143` 한 번 흔들림. 가설: Bits UI Content `preventScroll` 기본 true.
- m4b(메뉴 아래 여백 = 메뉴 높이 이상·탭 줄 포함 미만 경계) 살아남음 → 테스트 보강 후보.
- 그 밖: lint·check·unit 857·build 통과, e2e chromium 281 통과, 번들 분리 확인, 뮤턴트 8/9 잡음. 서버 전체 pytest는 Docker 없음으로 못 돌림(변경은 WEB_ROUTES 한 줄).

## QA 2차 (12-17): 반려 (테스트만)
- R1 닫힘(01208c2: onLogout·onLogin → reset, 세대 번호). 깜박임 회귀 없음. 여백 8px. m4b 잡힘.
- R3(반려 사유): 세대 번호 검사를 지운 뮤턴트가 diary 217개를 모두 통과. 명세 flows 11:599 "늦게 온 더 불러오기 응답은 버린다"의 테스트 없음. 개인정보에도 닿음(로그아웃 전 보낸 /me/diary가 늦게 오면 A 표지가 그려짐 — 구현은 맞음). test-designer: ① 로그아웃 전 응답이 늦게 와도 A 표지·본문 없음 ② 더 불러오는 중 다시 부르면 늦은 응답이 섞이지 않음.
- 권고(후속): 다른 탭 로그아웃 뒤 /diary가 빈 채 남음(웹 첫 주소로 안 감).

## QA 3차 (12-17): 반려 (테스트만)
- R3 닫힘(c2dd707 late-response ①② , 세대 번호 뮤턴트 잡음). account-switch 도우미 이동은 단언 그대로.
- R4(반려 사유): reset()의 세대 증가(store.svelte.ts:47)를 지운 뮤턴트가 살아남음. 순서: A 응답 붙잡기 → 로그아웃 → B 로그인 → A 응답 풀기(B는 다이어리를 아직 열지 않음) → B가 SPA 안에서 A 시즌 주소로. 원본은 /diary + B로 다시 부름, 뮤턴트는 A 본문이 보임. test-designer가 테스트 하나.

## QA 4차 (12-17): 통과
- R4 닫힘(7e6e099). R1·R3·R4 닫힘, R2 재현 없음(webkit 220/220). lint·check 통과, e2e diary chromium-390 220·webkit-390 220 통과. 세대 번호·reset 뮤턴트 모두 잡힘(onLogin만/onLogout만 남김은 살아남음, 반려 아님).
- features.json diary passes → true.
- 후속: #504(다른 탭 로그아웃 뒤 다이어리 빈 화면 — 그 화면에서 A의 줄·본문이 사라지는지 보는 테스트도 함께), webkit 메뉴 열림 순간 자리 시각 확인.
- **다음 시작점**: 초안 PR → ready → CI → 대표 머지 승인. 아지트는 #489(웹 탭), #501(M2, 세션 M), #490(1/8).
