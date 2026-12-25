> 독자: frontend-dev(구현), qa-reviewer, PM. 작성: test-designer(이슈 #543 아지트 배치 (가) 2차), 2026-12-18. 명세 커밋 4829377, 시즌 안 머리(안 3)는 5cd9fec. 상태: 구현 전(대부분 실패가 정상).

# 인수 테스트: 아지트 배치 (가) 2차(내 아지트 `/azit`, 남의 아지트 `/azit/{닉네임}`, 시즌 안 띠)

이 폴더의 파일은 구현이 고치지 않는다. 테스트가 틀렸다고 생각하면 고치지 말고 보고한다(`docs/engineering/testing.md`).

명세: `docs/design/flows/11-azit-diary.md` "아지트 배치 (가) 2차: 공통과 내 아지트"(공통 상태 이름, 방 화면 공통 배치, 화면 폭 표, 내 아지트 배치, 곧 올 기념품 흐림, 내 아지트 경계), "배치 (가) 2차: 남의 아지트"(상태 이름, 방 화면, 큰 카드, 작은 카드, 시즌 안 화면, 남의 아지트 배치 경계), "기념품 목록의 항목" 표 "그림" 줄. 시안 `design/current/azit-layout-543.md`(값의 근거).
PM 판단(12-18, 대표 결정 아님): ❓Q11-543a = A(내 아지트도 목록만 스크롤), ❓Q11-543b = A(큰 카드의 첫 질문·답은 시즌 요약 + 답 목록 두 요청). Q11-543c는 정함 B(12-18 대표 "추천대로", 명세 커밋 5ef219d "방 높이 규칙" 표)라 방 높이는 화면 폭·높이로 정한 값을 잰다(`room-height.e2e.ts`). 시즌 안 머리는 12-18 대표 결정 "안 3으로 진행. 마당보기 링크 남김."(#567)대로 본다. ~~❓Q11-567a = A(PM 판단, 마당의 ←는 지금 규칙)라 마당 쪽 새 테스트는 없다.~~ PM 12-18: Q11-567a는 Q11-544c B로 닫음. 아지트에서 연 마당의 ←("{닉네임}의 아지트 시즌으로" → 그 시즌 안 화면)는 `../azit-visit/yard-link.e2e.ts`가 본다. 이 폴더에는 마당 ←를 "시즌 탭"으로 보는 테스트가 없다(`season-band.e2e.ts` `yard_link_opens_the_yard_in_the_same_tab_and_device_back_returns`는 기기 뒤로 가기라 그대로다).

## 실행

| 명령(`web/`) | 하는 일 |
|---|---|
| `PW_PORT=4185 npx playwright test tests/acceptance/azit-layout --project=chromium-390 --project=chromium-360 --project=webkit-390` | 이 폴더 e2e |

- CI 목록(`ci.yml` web-e2e `playwright test --list`, `tests/rules/ci-steps.test.ts`)에 `mine`, `visit`, `season-band`, `wide`를 더한다(PM 몫).

## 테스트 방식

- 가짜 API는 새로 만들지 않는다. 내 아지트는 `../azit-tab/fake-api.ts`(`GET /me/azit`, 지금 = 서울 2026-12-20), 남의 아지트는 `../azit-visit/fake-api.ts`(`GET /azits/{nickname}`, 시즌 요약, `author_nickname` 거르기, 지금 = 서울 2026-12-26)를 `page.route`로 쓴다. 상태를 바꿀 때는 같은 가짜 서버의 값(`api.keepsakes`, `api.setWorld`)을 바꾸고 주소를 다시 연다.
- 준비 데이터: `visit-world.ts`. `manyWorld(n)` = 가람과 함께한 시즌 n개(이름에 숫자 없음, 공개일 늦은 순), `oneWorld()` = 크리스마스 시즌 하나(가람은 QC를 먼저 쓰고 QA를 나중에 씀), `ownerWithoutAnswersWorld()` = 답 없는 시즌 주인 솔방울.
- 방 크기: 방 그림 `img`의 상자를 방으로 본다. 상태(0·1·여럿, 불러오는 중, 실패, 더 보기 뒤)마다 상자(x·y·폭·높이)가 ±1px 안에서 같은지 본다.
- 목록만 스크롤: 목록 영역(`role=list`)의 `scrollTop`을 끝으로 바꾸거나, 목록 위에서 휠·`PageDown`을 쓴 뒤 방·목록 칸 머리·목록 영역·아래 탭(남의 아지트는 머리의 닉네임 글 줄도)의 상자가 그대로인지, `document.documentElement.scrollHeight ≤ innerHeight`, `scrollY = 0`인지 본다.
- 더 있다는 표시: 목록 영역을 찍어, 카드가 없는 왼쪽 여백 세로줄에서 위·아래 끝 8px 띠의 평균 밝기를 가운데 10px 띠와 비교한다(`helpers.ts` `edgeShade`). 15 이상 어두우면 그림자 있음, 6 이하면 없음. 스크롤 막대는 보지 않는다.
- 흐림: computed `filter`에 `blur(4px)`가 든 요소를 찾는다. 그 요소가 글을 품지 않는지, 흐리지 않은 2px 테두리 칸 안에서 잘리는지(overflow가 visible이 아님), `aria-hidden` 안인지 본다.
- 띠: `h1`에서 위로 올라가며 처음으로 칸 폭을 채우는 조상을 띠로 본다(`helpers.ts` `bandFacts`). 띠가 칸보다 좁게 그려지면 답까지 든 큰 덩어리가 잡혀 "답 없음" 검사에서 걸린다.
- 띠의 색과 선(안 3): 칸 왼쪽 끝 +3px 세로줄을 찍어(`helpers.ts` `bandStrip`, `rowRgb`) 줄마다 색을 그 자리 요소의 테마 색 `--bg`·`--ink`와 비교한다(`themeColours`). 테마마다 값이 달라 밝기 차이 고정값은 쓰지 않는다. `--bg`와 거리 10 안이면 바탕(`isBg`), `--bg`보다 `--ink`에 가까우면 먹 선(`isInk`)이다. y=0부터 바탕이 이어지는지(← 줄과 띠 몸 사이 선 없음), 먹 선이 y 172–173에 2줄인지 본다(띠 키 174). 내린 뒤 상태의 ← 줄 아래 선은 y 56–57이 먹 선인지 본다.
- 1280의 칸 밖: 칸 밖과 띠는 둘 다 `--bg`라 색으로 가를 수 없다. 띠와 ← 줄(←의 조상 중 칸 폭을 채우는 첫 요소)의 상자가 칸(x 400, 폭 480)과 같은지 본다.
- ← 줄 시즌 이름(`season-band.e2e.ts` `barTitleShown`): 글이 정확히 시즌 이름이고 `h1` 밖인 요소가 ← 줄 안(아래 끝 ≤ 57)에서 정말 보이는지 상자로 본다. 말줄임으로 잘린 글은 글 줄 점 검사(`../visible.ts`)가 상자 밖 점을 재므로, 상자 가운데 점(왼쪽에서 최대 20px)이 그 요소를 맞히고 조상까지 곱한 투명도가 0.2를 넘으면 보인다고 본다. 맨 위 상태 판정 경계는 `h1` 아래 끝 59(맨 위)와 53(내린 뒤)으로 잰다. 스크롤 뒤 `h1` 아래 끝이 그 값(±1)이 아니면(문서가 짧아 덜 내려감) 테스트가 실패한다.
- ←는 `../azit-visit/helpers.ts` `backArrow`(위 100px·왼쪽 1/3의 첫 버튼·링크)로 찾는다.
- 창 크기를 정하는 테스트(`room-height.e2e.ts`, 1280×800 `wide.e2e.ts`, 불러오는 중·실패 방 비교)는 chromium-360에서 건너뛴다. `mine`·`visit`의 방 값 테스트는 프로젝트 창 크기(390×844, 360×740)에서 `helpers.ts` `roomHeightFor`·`roomColumnFor`로 기대값을 낸다.
- 방 높이 규칙: `helpers.ts` `roomHeightFor(폭, 높이)` = 폭 ≥ 900 → 340, 높이 > 700 → 380, > 650 → 300, 그 밖 → 280. `room-height.e2e.ts`는 경계 창 크기를 `page.setViewportSize`로 정하고, 기대값은 명세 표에서 손으로 옮긴 값(`CASES`)을 쓴다. 두 값이 같은지도 본다.

## 구현이 맞춰야 할 공개 이름

| 화면 | 요소 | 셀렉터 | 근거 |
|---|---|---|---|
| 내 아지트 | 방 | `img` 이름 정확히 "내 아지트 방". 이 상자가 방 크기다(390×844: 높이 380·폭 390·x 0, 1280×800: 높이 340·폭 480·x 400) | 문구 azit-tab-copy 9절, flows "방 크기 값" |
| 남의 아지트 | 방 | `img` 이름 정확히 "{O 닉네임}의 아지트 방". 크기는 위와 같다. 불러오는 중·실패에도 같은 상자 | 문구 9절 "roomArt", flows "불러오는 중 / 실패" |
| 내 아지트 | 목록 영역 | `list`, 접근 이름에 "기념품"(목록 칸 머리 글자, content-writer), `tabindex="0"`, 항목마다 `listitem`. 목록 없음이면 없다 | flows "목록 영역 접근성", 내 아지트 배치 |
| 남의 아지트 | 목록 영역 | `list` 이름 정확히 "함께한 시즌", `tabindex="0"`, 카드마다 `listitem` | flows "목록 칸 머리" |
| 두 방 | 목록 칸 머리 | 목록·아래 탭 밖에 보이는, 글이 목록 접근 이름(`aria-label` 또는 `aria-labelledby`)과 같은 요소. 방 아래, 목록 영역 위 | flows "목록 영역" 정의 |
| 두 방 | 목록 영역 자리 | 위 끝 ≥ 칸 머리 아래 끝, 아래 끝 = 아래 탭 위 끝(±2) | flows "목록 영역" |
| 두 방 | 그림자 | 목록 넘침이고 맨 위가 아니면 위 가장자리, 맨 아래가 아니면 아래 가장자리가 어둡다. 넘침이 아니면 없다. 카드 밖에 읽히는 글이 없다 | flows "더 있다는 표시" |
| 남의 아지트 | 카드 링크 | `link`, 접근 이름 `^{시즌 이름}, {0-16 날짜}[^.]*\. {O 닉네임}의 답 보기$`. 목록 안 카드마다 링크 하나 | flows 큰 카드·작은 카드 "누름" |
| 남의 아지트 | 큰 카드 | 시즌 하나(첫 응답 `seasons` 1개, `next_cursor` null)일 때. 글에 시즌 이름, 날짜, "{O}의 답 보기", 질문 순서로 O의 답이 있는 첫 질문, 그 O의 답 | flows 큰 카드 |
| 남의 아지트 | 작은 카드 | 시즌 여럿일 때. 링크 상자 높이 64(±2). 질문·답 글 없음. 시즌 요약·답 목록·시즌 요청 없음 | flows 작은 카드 |
| 남의 아지트 | 더 보기 | `button` 이름 정확히 "더 보기", 글에 숫자 없음. 목록을 끝까지 내리면 화면 안, 아래 탭 위 | flows "더 불러오기" |
| 시즌 안 | 띠 | 유일한 `h1` = 시즌 이름, 맨 위 상태에서 `h1` 상자 위 y = 60(이름 한 줄). 띠(위 "테스트 방식")는 x = 칸 x, 폭 = 칸 폭, 모서리 0, `box-shadow: none`, 안에 64×64(±2) 요소 하나 이상, 주인 닉네임, 0-16 날짜, `article` 없음. 칸 왼쪽 +3px 세로줄이 y 0부터 바탕 한 색이고 y 172–173에 먹 선(이름 한 줄). 첫 답은 y 173 아래 | flows "시즌 안 화면" 표(5cd9fec) |
| 시즌 안 | ← 줄 | ←와 "마당 보기"는 문서를 내려도 상자가 같다(고정). 내린 뒤 상태(`h1` 아래 끝 ≤ 56)에만 `h1` 밖의 시즌 이름 글이 ← 줄 안에 보이고, 그 요소는 `aria-hidden="true"` 안, 제목 요소 밖, `text-overflow: ellipsis`, 한 줄. y 56–57 먹 선도 내린 뒤에만 | 같은 표 |
| 시즌 안 | 마당 보기 | `link` 이름 정확히 "마당 보기", 글도 같다, `href` 경로 `/i/{초대 코드}`(주소의 코드), 같은 탭, ← 줄 오른쪽 절반, 높이 ≥ 48. 같은 이름의 `button` 없음. 불러오는 중·실패·404에는 없다. 빈 상태에는 있다 | 같은 표 |
| 시즌 안 | 초점 순서 | ←에서 Tab → "마당 보기", 다시 Tab → 첫 `article` 안 | 같은 표 "초점 순서" |
| 시즌 안 | 받는 중 | ← 있음, 띠 174(같은 세로줄 검사), 시즌 이름·보이는 `h1`·마당 보기 없음. 이름이 한 줄이면 받은 뒤 선 자리가 같다 | 같은 표 "불러오는 중" |
| 시즌 안 | 실패·404 | 시즌 이름·마당 보기 없음, 174 띠 모양 없음 | 같은 표 |
| 시즌 안 | 긴 이름 | `h1`은 두 줄 이상, 가로로 넘치지 않고 말줄임 없음, 띠 선이 174보다 아래. ← 줄 이름은 "마당 보기" 왼쪽에서 끝나고 잘린다 | 같은 표 "긴 시즌 이름" |
| 내 아지트 | 곧 올 기념품 그림 | 항목 안 computed `filter`에 `blur`가 든 요소는 모두 `blur(4px)`를 담는다. 그 요소는 글을 품지 않고, 흐리지 않은 테두리 2px 칸 안이고, 그 사이에 `overflow`가 `visible`이 아닌 조상이 있고, `aria-hidden="true"` 안이다 | flows "곧 올 기념품 흐림" |
| 내 아지트 | 받은 기념품 | 항목 안에 `blur` 없음 | 같은 표 "받은 기념품" |
| 남의 아지트 | 흐림 | 문서 안에 computed `filter`에 `blur`가 든 요소가 없다 | flows 남의 아지트 방 "흐린 그림 없음" |

## 파일과 명세

| 파일 | 덮는 명세 |
|---|---|
| `mine.e2e.ts` | 방 상자가 목록 없음·하나·여럿에서 같다, 프로젝트 창 크기의 방 값(규칙 표), 불러오는 중·실패에서 같다, 목록 없음 → 곧 올 것만. 목록만 스크롤(scrollTop·휠·PageDown, 문서 높이), 목록 영역 자리, 넘침일 때만 스크롤, 같은 탭 다시 누름 → 목록 맨 위·방 그대로. list·tabindex·listitem, 목록 없음이면 목록 영역 없음. 그림자 맨 위·맨 아래·넘침 아님. 흐림 4px, 받은 것 또렷, 글 또렷, 테두리 칸이 자름, aria-hidden, 여럿 중 곧 올 것만 흐림 |
| `visit.e2e.ts` | 방 상자가 시즌 하나·여럿·둘·여덟·더 보기 뒤 같다, 프로젝트 창 크기의 방 값(규칙 표), 불러오는 중·실패에서 같다. 목록만 스크롤(머리 닉네임 포함), 방 위 휠도 문서를 움직이지 않음, 문서 높이, 목록 영역 자리, 넘침일 때만 스크롤, 아래 탭이 화면 아래 끝. 접근성. 그림자 맨 위·맨 아래·가운데·넘침 아님, 카드 밖 글 없음. 큰 카드(첫 질문 = 질문 순서, 답 안 한 질문 건너뜀, O의 답만, 두 요청과 `author_nickname`, 답 없는 주인 → 첫 질문만, 받기 전에도 이름·날짜·"답 보기", 요약 503·끊김 → 질문·답 줄 없고 오류 줄 없음, 누르면 시즌 안, 더 보기 없음). 작은 카드(질문·답 없음, 높이 64, 다른 요청 없음, `next_cursor` 있는 1개도 작은 카드, 누르면 그 시즌). `limit` 50, 더 보기(커서, 차례, 끝에서 사라짐, 숫자 없음, 탭 위, 빈 페이지면 사라짐), 첫 페이지 `[]` = 방문 불가. 흐림 없음(하나·여럿) |
| `season-band.e2e.ts` | 맨 위 상태(`h1` 하나·닉네임은 `h1` 아님, 첫 줄 y 60, y 0부터 한 색·선 없음·174 선, 칸 폭·카드 아님, 그림 64·이름·주인 줄·날짜, 답은 띠 아래, ← 줄에 이름 없음, 스크롤할 것 없으면 이름 안 나옴), ← 줄 고정(←·마당 보기 자리 그대로, 띠 몸과 답은 100 내리면 100 올라감), 내린 뒤 상태(이름 나타남·올리면 사라짐, 경계 59/53, aria-hidden·제목 아님, y 56 선), 마당 보기(링크·이름·`/i/{코드}`, 오른쪽·48, 같은 탭·뒤로, 내려도 보임, 초점 순서, 긴 이름이 밀어내지 않고 …), 긴 이름(`h1` 줄바꿈·안 잘림·띠 늘어남), 불러오는 중(174, 글·링크 없음, ← 있음, 한 줄 이름이면 안 밀림), 요약 503·404(띠·링크 없음), 빈 상태(띠·링크 있음), 문서 제목 |
| `room-height.e2e.ts` | 방 높이 규칙(Q11-543c B): 390×844·701 → 380, 390×700·375×667·390×651 → 300, 390×650·360×640 → 280, 899×800 → 380, 899×640 → 280, 900·1280 × 800·640 → 340. 창마다 내 방(목록 없음·하나·여럿·불러오는 중·실패)·남의 방(시즌 하나·여럿·불러오는 중·실패) 상자가 그 값이고 서로 같다. 폭 ≤ 440이면 방 폭 = 화면 폭·x 0, ≥ 900이면 480·가운데. 창 높이를 바꾸면 다시 열지 않아도 방 높이가 따라간다. 360×640에서 두 방 모두 목록만 스크롤(문서 높이 = 화면 높이, 방·칸 머리·목록·탭 제자리) |
| `wide.e2e.ts` | 1280×800: 내 방·남의 방 340×480 칸 안(항목 수 상관없음), 두 목록만 스크롤, 띠 폭 480, 띠·← 줄 상자가 칸(x 400, 폭 480)과 같음·← 줄과 마당 보기는 칸 안에서 고정 |

## 테스트하지 않는 것

- 아지트 주인 말풍선 자리(#552), 마당에서 ←가 가는 곳(Q11-544c B, `../azit-visit/yard-link.e2e.ts`가 본다).
- 시즌 안: 주인 줄 아이콘 28·간격 값, 간판체 24/1.25, ← 줄 이름 글자 크기 22, 마당 보기 밑줄·글자 모양, 1280의 `h1` y·띠 키 값(명세가 390·360만 값을 준다), 기기 뒤로 돌아온 스크롤 자리, 닫힌 시즌·그사이 지운 시즌의 마당 보기(마당 규칙 그대로).
- 목록 영역 높이 "약 242"·"약 282"(명세가 "약"이라 값으로 보지 않는다. 대신 칸 머리 아래 ~ 아래 탭 위를 본다), 잘린 카드(명세 "따로 맞추지 않는다"), 스크롤 막대 4px, 그림자 색 0→55%의 정확한 값, 큰 카드의 답 두 줄 말줄임, 작은 카드 그림 48·큰 카드 그림 56, 띠 안쪽 여백·글자 크기.
- 함께 거는 값(채도·대비·밝기·배율·막). 명세가 "시안(designer)"이라 흐림 4px만 본다.
- 시즌 하나 ↔ 여럿이 다음 부르기에서 바뀜, 시즌 안에서 뒤로 → 목록 스크롤 자리 지킴(명세 "지키지 못해도 잘못이 아니다").
- 다른 폴더의 기존 테스트(`../azit-tab`, `../azit-visit`)와의 겹침은 고치지 않았다. 아래 "모호한 점" 6.

## 모호한 점

1. "방"이 어느 상자인가: 명세는 방 높이·폭을 말하지만 요소를 정하지 않는다. 테스트는 방 그림 `img`("내 아지트 방", "{O}의 아지트 방")의 상자로 잰다. 방 그림을 방보다 작은 요소로 그리면 실패한다.
2. 큰 카드·작은 카드의 화면 읽기 이름 "{시즌 이름}, {공개일}. {O 닉네임}의 답 보기"에서 "{공개일}"이 날짜 글자("12월 25일")인지 줄 글("12월 25일에 열렸어요")인지 모른다. 둘 다 받는다(날짜 뒤 마침표 전까지 아무 글).
3. "더 보기" 버튼이 `role=list` 안에 있는지 밖에 있는지 명세가 정하지 않는다(list 자식은 listitem이어야 한다). 테스트는 자리만 본다(끝까지 내리면 화면 안·아래 탭 위).
4. 그림자를 어떻게 그리는지(검정 그림자 층, mask로 흐리기) 명세는 "옅은 그림자(검정 0→55%)"만 말한다. 테스트는 카드 밖 왼쪽 여백이 어두워지는지 본다. mask로 카드만 흐리게 하면 실패한다. 카드가 목록 왼쪽 끝에 붙어 여백이 4px보다 좁아도 실패한다(내 아지트 카드 좌우 여백은 명세에 없다. 시안은 남의 아지트와 같은 20).
5. 띠 선·바탕은 픽셀로 본다(칸 왼쪽 +3px). 이 세로줄에 ← 그림이나 다른 것이 그려지면 잘못 잰다. ← 버튼은 왼쪽 여백 안쪽(-12)이라 x 3–5는 비어 있다고 보았다.
8. 시즌 안 실패·404에 `h1`이 있어도 되는지 명세에 없다. 테스트는 시즌 이름·마당 보기·띠 모양이 없는지만 본다. "404"는 시즌 요약이 404인 경우로 읽었다(명세 "방문 불가(`404`)"가 아지트 조회 404인지 요약 404인지 둘 다 읽힌다).
9. 초점 순서는 WebKit에서 건너뛴다(Safari Tab은 기본으로 링크를 건너뛴다).
6. 기존 `../azit-visit/room.e2e.ts` `next_page_of_joint_seasons_is_fetched_with_the_cursor_and_shown_once`의 `scrollUntilVisible`은 창·`main`을 스크롤하고 "더 보기"를 누른다. 목록 영역만 스크롤이 되면 그 도우미가 목록 영역을 내리지 못해도 "더 보기"가 처음부터 화면 안이면 지나간다. 화면 안에 없으면 그 테스트가 실패할 수 있다. 실패하면 PM이 그 도우미에 목록 영역 스크롤을 더한다(acceptance-change).
7. 내 아지트 "같은 탭 다시 누름 → 목록 맨 위"는 planner 판단이다. 기존 `../azit-tab/tabs.e2e.ts`의 "같은 탭 다시 누름 → 방 맨 위"와 함께 본다.
10. 방 폭 441–899(#543 room-height): flows는 "900 미만이면 화면 폭"이라 하고 `system.md` 10-1은 칸 폭 min(W, 440)이다. 899×800 등에서는 방 높이만 재고 폭·x는 재지 않는다(`roomColumnFor` = null).
11. 창 높이를 바꾸면(가로·세로 돌림, 창 크기 바꿈) 다시 열지 않아도 방 높이가 따라가야 하는지 명세가 따로 말하지 않는다. "방 높이는 화면 폭과 화면 높이로만 정한다"에서 그렇게 읽어 `room-height.e2e.ts`에 한 테스트로 넣었다.

## #644 머리(2026-12-21, test-designer, QA 권고)

`head-644.e2e.ts`: 내 아지트 `h1`은 하나이고 "나의 아지트"다. 남의 아지트 머리 ←(`../azit-visit/helpers.ts` `backArrow`)의 `color`와 안 svg의 칠·선 색이 모두 `var(--on-bg)` 계산값과 같고, 그 값이 흰색(밝기 > 0.85)이다.

## 12-22 #677: 넘치지 않는 목록은 한 항목으로

단추 줄(56px)이 방 아래로 와서 360×740은 목록 영역이 145px, 두 항목(174px)이 넘친다(PM 판단: 받아들임). `mine.e2e.ts`의 `keepsake_list_overflows_only_when_the_items_are_taller_than_the_area`·`keepsake_list_that_fits_has_no_shading`은 "든다" 경우를 두 항목(`TWO`) → 한 항목(`FITS`)으로 바꿨다. 단언은 그대로. 360에서 아래 그림자 늘 켬·넘침 늘 끔 변형이 잡힌다.

## 12-22 #677: 내 아지트 머리 닉네임(`head-677.e2e.ts`)

작성: test-designer, 2026-12-22. 명세 커밋 976603b(flows 11 "방 화면 공통 배치" 표 "내 아지트 머리 닉네임:" 여섯 줄, "남의 아지트 머리(12-22 #677)" 줄). 대표 12-22 "점 모양: 가운데점 / 닉네임크기: 나의 아지트와 같게 / 장식 더하기: 없음". 계약 `GET /me/azit` `nickname: str | null`(바뀌지 않음). 상태: 구현 전(닉네임이 있어야 하는 테스트는 실패가 정상).

실행: `PW_PORT=4185 npx playwright test tests/acceptance/azit-layout/head-677.e2e.ts --project=chromium-390 --project=webkit-390`. 테스트가 창 크기(390×844, 360×740)를 스스로 정하므로 chromium-360에서는 건너뛴다.

### 재는 방법

- 머리: `h1`에서 위로 올라가며 처음으로 화면 폭을 채우는 조상. 높이 56(±0.5), `h1` 왼쪽 = 머리 왼쪽 + 20(±1)(system.md 4-1).
- 가운뎃점: 머리 안에서 글이 정확히 "·"(U+00B7)인 가장 안쪽 요소. 닉네임: 머리 안에서 글이 닉네임(또는 "…"로 끝나는 그 앞부분)인 가장 안쪽 요소, 닉네임 칸 = 그 요소부터 `h1`·점을 품지 않는 가장 바깥 조상.
- 아래선(baseline): 요소 끝에 0×0 inline-block을 잠깐 넣어 그 아래 끝 y를 잰다. 세 아래선이 ±1 안.
- 간격: 점 왼쪽 − `h1` 오른쪽 = 8(±1), 닉네임 칸 왼쪽 − 점 오른쪽 = 8(±1).
- 한 줄: 글 Range의 상자 위 y가 한 가지.
- "…": 닉네임 칸 안 요소 중 `text-overflow: ellipsis`이면서 `scrollWidth > clientWidth`인 것이 있거나, 글이 "…"로 끝나고 앞이 닉네임의 앞부분.
- 글자: 닉네임의 계산된 `font-family`·`font-size`·`font-weight`·`color`·`text-shadow`가 `h1`과 같고 `color`는 `var(--on-bg)`. 점은 `font-family`·`font-size`가 `h1`과 같고 `color`가 `var(--on-bg-sub)`, `text-shadow: none`. 재기 전 `document.fonts.ready`를 기다린다.
- 읽기: 머리의 `ariaSnapshot()`에 점 글자가 없고, `heading "나의 아지트" [level=1]` 다음 줄(이름 없는 묶음 줄 건너뜀)이 닉네임 글이다.
- 장식 없음: 머리 안 svg·img·canvas·picture·`role=img`가 0개, 닉네임 칸에 테두리·바탕이 없다.
- 남의 아지트: 위 100px 안 글에 점 비슷한 글자(U+00B7, U+2022, U+2219, U+22C5, U+30FB, U+FF65)와 "나의 아지트"가 없고 O 닉네임이 있다.
- 늦은 응답: `../diary/accounts.ts`(계정 A·B, 더보기 로그아웃, 번호 로그인)와 `textWatch`. A의 `GET /me/azit`을 문(gate)으로 붙잡고 로그아웃·B 로그인 뒤 연다. 없음을 보는 창 0.6초가 이 파일의 유일한 고정 기다림이다(`../diary/late-response.e2e.ts`와 같다).

### 명세 문장 ↔ 테스트

| 명세 줄 | 문장 | 테스트 |
|---|---|---|
| 모양 | 한 줄: "나의 아지트" · {닉네임}, 왼쪽부터 h1·점·닉네임, 아래선 맞춤, 간격 8, 높이 56, 제목 자리 왼쪽 20 | `nickname_sits_right_of_the_h1_after_a_middle_dot_on_one_line`(390·360) |
| 모양 | 전구 줄·문패·깃발·픽셀 점·별이 없다 | 같은 테스트(`expectNamedHead` 장식 없음), 모든 닉네임 있는 테스트 |
| 글자 | 닉네임 = h1과 같은 글꼴·크기·색(`--on-bg`)·그림자. 점 = 같은 글꼴·크기, 색 `--on-bg-sub`, 그림자 없음 | `nickname_has_the_same_font_size_colour_and_shadow_as_the_h1_and_the_dot_is_sub_coloured` |
| 긴 닉네임 | 닉네임만 줄인다, 한 줄 끝 "…", 두 줄이 되지 않는다, 높이 56 | `twenty_character_nickname_shrinks_to_one_line_ending_with_an_ellipsis_and_head_stays_56`(390·360), `twenty_emoji_nickname_also_stays_on_one_line_with_an_ellipsis` |
| 긴 닉네임 | h1과 가운뎃점은 줄지 않는다, 머리 높이 그대로 | `long_nickname_does_not_shrink_the_h1_or_the_dot_and_does_not_move_the_room` |
| 긴 닉네임(성질) | 1–20자 아무 닉네임: 한 줄, 56, h1 자리 그대로, 넘치지 않으면 다 보임 | `for_any_nickname_up_to_twenty_characters_the_head_is_one_line_56_high_and_the_h1_does_not_move`(fast-check seed 677 표본 14 + 경계 4, 360) |
| (이모지, PM 브리핑) | 이모지 닉네임도 한 줄 | `emoji_nickname_stays_on_one_line` |
| 없는 때 (1) | `nickname` null → h1만 | `before_a_nickname_is_made_the_head_has_only_the_h1` |
| 없는 때 (2) | 불러오는 중 → 없음. 받은 뒤 붙어도 h1 자리 그대로 | `while_my_azit_is_loading_there_is_no_dot_or_nickname_and_the_h1_keeps_its_place_when_it_arrives`, `while_my_azit_is_loading_at_360_the_h1_keeps_its_place_when_the_nickname_arrives`, `when_coming_back_to_the_azit_tab_the_old_nickname_is_not_shown_while_my_azit_loads_again` |
| 없는 때 (3) | 불러오기 실패 → 없음. (다시 시도로) 받은 뒤 붙어도 h1 자리 그대로 | `when_my_azit_fails_to_load_{server_error,network_cut}_there_is_no_dot_or_nickname_and_retry_success_adds_them_without_moving_the_h1` |
| 없는 때 (3) | 세션 확인 실패 → 없음 | `when_the_session_check_fails_{server_error,network_cut}_my_azit_shows_no_dot_or_nickname` |
| 읽기 | h1 다음 닉네임, 점은 읽지 않음(`aria-hidden="true"`) | `screen_reader_reads_the_h1_then_the_nickname_and_never_the_dot`, `the_dot_element_is_aria_hidden_true` |
| 읽기 | h1은 하나, 닉네임은 h1 밖(제목 아님) | `there_is_exactly_one_h1_and_the_nickname_is_not_a_heading` |
| 바꾼 뒤 | 머리 닉네임 = 마지막으로 받은 `GET /me/azit`의 `nickname` | `head_nickname_is_the_nickname_of_the_my_azit_response_not_the_profile` |
| 바꾼 뒤 | 같은 기기에서 프로필 수정으로 바꾸고 아지트 탭을 열면 새 닉네임 | `after_changing_the_nickname_in_profile_edit_on_this_device_opening_the_azit_tab_shows_the_new_nickname` |
| 바꾼 뒤 | 다른 기기에서 바꾸면 다음 `GET /me/azit`에서 새 닉네임 | `after_another_device_changes_the_nickname_the_next_my_azit_response_shows_the_new_nickname` |
| (세션 세대, web-client-auth.md) | 로그아웃·다른 계정 로그인 뒤 늦게 온 앞 계정 응답의 닉네임이 보이지 않는다 | `late_my_azit_response_of_the_account_before_logout_never_shows_its_nickname_{before_b_opens_the_azit,while_b_is_on_the_azit}` |
| 남의 아지트 머리 | 바꾸지 않는다, 가운뎃점·장식을 더하지 않는다 | `visited_azit_head_has_no_middle_dot_and_no_my_azit_title`(390·360) |

### 테스트하지 않는 것

- 예의 글자 수("390에서 약 11자, 360에서 약 9자"): 명세가 "약"이라 값으로 보지 않는다. 넘침과 "…"만 본다.
- 간판체에 없는 점을 Title Fill로 그리는지: 계산된 `font-family`가 h1과 같은지만 본다(실제로 쓰인 글꼴은 브라우저가 알려 주지 않는다).
- 남의 아지트 머리가 1차와 픽셀까지 같은지: 점·"나의 아지트"가 없는지만 본다. ← 색은 `head-644.e2e.ts`.

### 모호한 점(#677)

1. 가운뎃점을 CSS `::before`(DOM 글 없음)로 그려도 되는지: 명세가 "가운뎃점 글자"와 `aria-hidden="true"`를 말해서 DOM 요소 + `aria-hidden`으로 본다. `::before`로 그리면 실패한다.
2. 긴 닉네임을 화면 읽기 프로그램이 다 읽는지(줄인 글을 읽는지) 명세에 없다. 짧은 닉네임에서만 읽기 순서를 본다.
3. 머리 오른쪽 안쪽 여백(20)을 닉네임 칸이 지켜야 하는지 이 줄에 없다(system.md 4-1은 "좌우 20"). 테스트는 화면 오른쪽 끝을 넘지 않는지만 본다.
4. 세션 확인 실패 화면에 h1이 있어야 하는지 명세에 없다. 닉네임 글과 점 글자가 화면 어디에도 없는지만 본다.
