# 2026-12-11 — 시즌 탭·읽기 시트 로그인 링크·웹 첫 주소 화면 시안 (#259)

- **한 일**:
  - 시안 3 시즌 탭: `design/current/flow-14-season-tab.html`(+ `.md`). 참여 중, 빈 상태(폰·폭 360·넓은 웹), 불러오는 중, 불러오지 못함, 넓은 웹 폭, 그냥 로그인 시트 8장.
  - 시안 4 읽기 시트 로그인 링크: `flow-03-reveal.html`에 3-7L(처음 온 사람), 3-7C(닫힌 시즌) 추가, `flow-03-reveal.md` 표 갱신.
  - 시안 1·2: 이미 `flow-01c-landing.html`에 있었다. 구현(`Landing.svelte`)과 대조하고, 서비스 이름 자리를 더하고, `flow-01c-landing.md`에 "#259 확인"을 적었다.
  - 문구는 #258(PR #285 `docs/content/season-tab-copy.md`) 추천안을 썼다. 머지 전이라 "문구 #285"로 표시했다.
  - `system.md` 9-7 확인: 화면별 이름 줄이 없어 고칠 곳 없음.
- **결정**: 닫힌 시즌의 읽기 시트는 "쓰기"와 맨 위 한 줄을 빼고 로그인 링크를 시트 맨 위에 둔다(추천). 시즌 카드는 남은 날 수를 쓰지 않고 공개 칩 + 닫힘 + 내가 만듦 칩만 둔다. 상단 버튼은 가로 둘.
- **남은 일**: 대표 확인은 끝났다(12-11). #285 머지 뒤 문구 표기 "문구 #285"를 지운다. 웹 첫 주소 화면의 별·봉투·우표 그림과 서비스 이름 자리는 구현에 없다(`flow-01c-landing.md`).
- **막힌 것**: 없음. 웹 아래 탭의 실제 항목은 `TabBar.svelte`가 정한다(시안은 a4의 4개). frontend-dev가 맞춘다.
- **다음 시작점**: `design/current/flow-14-season-tab.md`를 읽고 #260(시즌 탭), #262(읽기 시트 로그인 링크)를 구현한다.
- **점검**: `python design/tools/check.py design/current/flow-01c-landing.html design/current/flow-03-reveal.html design/current/flow-14-season-tab.html --shots /tmp/shots` → fir·night 모두 콘솔 0 · 48px미만 0 · 13px미만 0 · 대비미달 0.
- **결정(12-11 대표)**: 14-1·14-2 상단 버튼은 A 가로 둘, 빈 상태는 눈 마당 + 트리를 화면 가득(말풍선은 트리 중간, 넓은 화면은 A 가운데 칸만 폭 480), 닫힘은 점선 칩. 1280 폭 장면 14-2w 추가. check.py fir·night 모두 0.
