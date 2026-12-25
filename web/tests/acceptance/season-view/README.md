> 독자: frontend-dev(구현), qa-reviewer, PM. 작성: test-designer(이슈 #568, #567 ②), 2026-12-19. 상태: 구현됨(#568). 2026-12-20 #590·#587·Q11-590a·#614 시험을 더했고 브랜치 `fix/587-season-view-height`(9c84ff5 뒤)에서 모두 통과한다. 처음 상태 기록은 아래 "테스트 자체 검증".

# 인수 테스트: 시즌 안 화면 공통 — 목록 카드 · 한 장 화면 (#568)

이 폴더의 파일은 구현이 고치지 않는다. 테스트가 틀렸다고 생각하면 고치지 말고 보고한다(`docs/engineering/testing.md`).

대표 원문(12-19 #568): "같은 기능을 하는건데 화면이 다른게 이상해", "u1로", "평평한카드로 해줘", 4줄 "ㅇㅇ", 미리보기 "1225에 넣고싶음", 표시 "x-b-390 · 안 B · 아래 띠 (최근 한마디 + ›)".

명세: `docs/design/flows/11-azit-diary.md` "시즌 안 화면 공통: 목록 카드 · 한 장 화면 [12/25] (12-19 #568)"(이름 표, 답마다 한마디 상태, 두 화면이 다른 곳, 목록 카드, 한마디를 부르는 답, 부르는 때, 미리보기 실패 줄, 한 장 화면, 경계), "다이어리" 절의 "한마디 자리 [12/25]"·"다이어리 시즌 안 화면에만 있는 것", `07-after-reveal.md` "쓰는 곳", "넣음·미룸", "화면 상태", "한마디 요청 결과". 시안 `design/current/u1-568.md`(표시는 안 B). 쓰던 글은 같은 절 "쓰던 글 (12-19 대표 Q11-568a)"(a0b309c). 계약(바뀌지 않음): `contracts/comments.md`, `contracts/diary.md`, `contracts/azits.md`, `contracts/answers.md`.

범위 밖: ❓Q11-568b("봤다", [1/8]로 미룸), 머리 띠 모양(#567, `azit-layout`), 다이어리 공개 전 안내 한 줄의 글(content-writer), 다이어리 "다시 부름" 뒤 한마디 상태, 한 장의 ⋯ 고치기(종이 글쓰기).

## 실행

| 명령(`web/`) | 하는 일 |
|---|---|
| `npx playwright test tests/acceptance/season-view --project=chromium-390` | 이 폴더 e2e(프로젝트 하나에 126개, 대부분 두 화면에 한 번씩) |

- `playwright.config.ts`의 `testMatch`가 이 폴더를 이미 줍는다. 화면이 없으면 테스트마다 기다림 한도까지 기다린다. 확인할 때는 `--timeout=15000`. 다른 작업과 같이 돌리면 `PW_PORT=<포트>`.
- `wide.e2e.ts`는 `test.use`로 1280×800을 쓴다(프로젝트 폭과 상관없다).
- CI 목록(`ci.yml` web-e2e `playwright test --list`, `tests/rules/ci-steps.test.ts`)에 이 폴더의 e2e 열(`list-card`, `one-page`, `one-page-hanmadi`, `loading`, `failure`, `diary`, `draft`, `wide`, `height`, `has-comments`)이 있다(#590에서 셋을 더함). WebKit job 목록에는 `one-page`·`height`가 있다.
- `card-comments-load.test.ts`는 Vitest(Node)다. `npx vitest run tests/acceptance/season-view`.

## 테스트 방식

- 두 화면을 같은 테스트로 돌린다. `for (const screen of ['azit', 'diary'])`로 describe를 둘 만든다. 다이어리에만 있는 것은 `diary.e2e.ts`.
- 새 세계를 만들지 않는다. `fake.ts`가 화면마다 기존 가짜를 깔고 그 위에 한마디 경로 넷만 더 건다.
  - 남의 아지트: `../azit-visit/fake-api.ts`(나 = 털실, O = 가람, 시즌 `7K3M-Q9TD` 공개 서울 12-25 19:00, 지금 = 서울 12-26 12:00). 질문을 답 수만큼 만들고 O가 모두 답한다.
  - 다이어리: `../diary/fake-api.ts`(나 = 털실, 지금 = 서울 12-11 10:00). 기본은 공개 후 링크 시즌 "가을 독서 모임"(공개 11-30). `diarySeason`으로 공개 전·혼자·지운 시즌·닫힘을 고른다. `/diary/{시즌 id}`를 주소로 바로 연다(flows 11 "주소").
  - 한마디 가짜(`FakeComments`): 계약 응답 모양, 최신순(`created_at`·`id` 내림차순), 숨긴 한마디는 답 주인·쓴 사람에게만, `is_hidden`은 답 주인에게만 값. 다이어리는 계약 검사 순서대로 지운 시즌 `404` → 공개 전 `409 not_revealed` → 보관·지운 질문 `404`(화면이 부르면 그 응답을 받는다. 테스트는 "부르지 않는다"를 요청 수로 본다).
  - 답마다 덮어쓰기(`onAnswer`), 응답 붙잡기(`holdGet` → `release(reply?)`), 답 id마다 `GET` 수(`getsOf`).
- 글에는 숫자가 없다(질문·본문·한마디·닉네임). 개수 검사는 날짜 글을 뺀 카드 글·라벨에 숫자가 없는지 본다.
- "지금 보이는 장"은 한 장 화면 안에서 뷰포트 안에 보이는 질문 글로 정한다(`shownQuestion`). 질문이 둘 이상 보이면 실패한다.
- 화면 근처만 부름: 맨 위에서 카드의 위 끝이 `innerHeight + 400 + 60` 밖이면 `GET` 0번, 화면 안이면 1번. 60px는 경계 여유다(경계 바로 근처 카드는 판정하지 않는다).

## 테스트 자체 검증 (2026-12-19)

- 지금 main(chromium-390): 110개 중 109개 실패. 실패 이유는 기능 부재다: 목록 카드(`article` "…에 남긴 답" + 질문 단추)가 없다(92개, 화면은 앞 판 article·"더 읽기"·답마다 입력 줄로 그려졌다), 미리보기 실패 줄이 없다(14개), 그 밖 3개. 통과 1개: 남의 아지트 `many_comment_requests_answered_401_go_to_the_web_front_once`(지금 구현도 401이면 첫 주소로 한 번 간다. 지킴 검사).
- 폐기용 사본에 남의 아지트 시즌 안 화면만 규칙대로 고친 참조 구현을 만들어 남의 아지트 쪽 49개가 모두 통과함을 봤다. 그 위에 틀린 구현 다섯을 넣었다(남의 아지트 쪽 49개):
  1. 목록 카드마다 입력 줄을 남김 → 3개 실패(`the_list_has_no_comment_input…`, `a_card_has_no_text_links…`, `a_page_shows_…exactly_one_input`)
  2. 실패 줄을 카드마다 그림(맨 위 줄 없음) → 6개 실패(`five_failed_previews…` 등)
  3. 한 장을 열 때 GET을 다시 보냄 → 3개 실패(`each_answer_is_fetched_once…` 등)
  4. 모든 답을 바로 부름(400px 무시) → 2개 실패
  5. 미리보기에 가장 오래된 한마디 → 14개 실패
  6. (`draft.e2e.ts`, 7개) 장을 넘길 때 모든 쓰던 글을 비움 → 4개 실패
- 참조 구현을 만드는 동안 테스트가 잡은 실수 둘: 본문 칸이 질문 단추의 누르는 영역을 덮음(`tapping_anywhere…` 가운데), 다시 부르는 동안 줄이 사라짐(`while_retrying…`).
- 같은 참조 구현에서 앞 판 폴더(`azit-hanmadi`, `azit-visit`, `azit-layout`)를 돌려 부딪치는 테스트를 찾아 아래 "앞 판 테스트를 바꾼 것"처럼 고쳤다. 고친 뒤 그 세 폴더 + 이 폴더 남의 아지트 쪽은 모두 통과했다.
- 다이어리 쪽은 참조 구현을 만들지 않았다. 다이어리 테스트는 지금 main에서 모두 기능 부재로 실패하는 것만 확인했다. 다이어리 앞 판 폴더(`diary`)와의 부딪침은 글로만 찾았다(`list.e2e.ts` 둘).

## 구현이 맞춰야 할 공개 이름

| 요소 | 셀렉터(`helpers.ts`) | 근거 |
|---|---|---|
| 목록 카드 | `role="article"`, 이름이 "{날짜}에 남긴 답"(정규식 `/에 남긴 답$/`). 남긴 날은 서울 "12월 1일" | flows 11 "목록 카드" 접근성 |
| 카드의 질문 단추 | 카드 안 `button`, 이름이 정확히 질문 글. 높이 48 이상. 카드 안 다른 단추는 다이어리 ⋯("이 답에 할 수 있는 것")뿐. 링크 0 | 같은 줄 |
| 카드 누름 | 카드의 날짜 줄 왼쪽, 가운데, 띠 왼쪽, 띠 오른쪽을 마우스로 눌러도 그 답의 한 장이 열린다 | "누르는 곳" |
| 본문 4줄 | 긴 본문의 끝 글을 잘라 내는 조상(overflow ≠ visible)의 보이는 높이 ÷ 본문 줄 높이가 3.5 초과 5.1 미만. 카드 안 어떤 요소(또는 `::before`·`::after`)의 `background-image`나 `mask-image`에 gradient가 있다(흐림) | "본문" |
| 평평한 카드 | article 자신 또는 같은 크기 자식 하나가 `border-top-width: 2px`, `box-shadow: none` | "표면" |
| 카드 아래 띠 | 카드 글(`textContent`)로 본다. 미리보기: 쓴 사람 닉네임 + 본문, 한마디 날짜 없음, 내 것은 `털실(나)`. 띠가 `aria-hidden`이어도 된다. 그 밖 모든 상태는 띠가 없다: "열기" 글자 없음(12-21 #644, `expectNoBand`) | "카드 아래 띠", 12-21 대표 #644 3번 |
| 꺾쇠 › | 카드 안에서 글이 "›"뿐인 요소 또는 32px 이하 `svg` 가운데 카드 오른쪽 30% 안에 있는 것(다이어리 ⋯ 단추 안은 뺀다)이 정확히 하나. 가운데 높이가 카드 높이의 75% 아래, 카드 아래 끝·오른쪽 끝에서 32px 안, 자신이나 조상이 `aria-hidden="true"`. 띠가 있으면 그 ›를 감싼 48px 이하 상자에 둥근 테두리·바탕이 없다(원 없음) (`cardCorner`, `expectBand`) | 12-21 대표 #644 3번 |
| 한 장 화면 | `role="dialog"` + `aria-modal="true"`, 안에 이름이 정확히 **"뒤로"**인 단추(←) | "역할", 몸 = `AnswerFlip` |
| 앞·뒤 단추 | 한 장 안 단추, 이름이 정확히 **"이전 답"**·**"다음 답"**. 첫 장의 앞, 끝 장의 뒤는 보이지 않는다(`toBeHidden`: 없거나 숨김) | "앞·뒤 장", "첫 장·끝 장" |
| 한 장 머리 | 한 장 안 heading 하나가 아지트는 O 닉네임, 다이어리는 시즌 이름을 품는다. 열면 초점이 heading(또는 그 안) | "두 화면이 다른 곳", "초점" |
| 한 장 한마디 목록 | 한 장 안 `role="list"` 이름 정확히 "한마디", 줄은 `listitem`(07 그대로) | 07 |
| 입력 줄 | 아지트 `가람님에게 한마디`, 다이어리 `내 답에 한마디` 자리표시. 화면에 보이는 입력 줄 수: 목록 0, 한 장 1 | "입력 줄", "두 화면이 다른 곳" |
| 미리보기 실패 줄 | `role="status"`, 글에 "한마디를 불러오지 못했어요.", 단추 "다시 시도하기" 하나. 줄 아래 끝 ≤ 첫 카드 위 끝 | "미리보기 실패 줄" |
| 한 장 실패 줄 | 한 장 안 글 "한마디를 불러오지 못했어요." + 단추 "다시 시도하기" | "한 장 화면" |
| 읽을 수 없게 된 답 | 한 장 안 글 `GONE_LINE`("이 답의 한마디를 이제 볼 수도 쓸 수도 없어요."), 다시 시도 없음 | 07 "한마디 요청 결과" |
| 다이어리 ⋯ | 카드·한 장 안 단추 "이 답에 할 수 있는 것", 메뉴 `role="menu"`(diary 폴더 그대로) | "다이어리 시즌 안 화면에만 있는 것" |

## 파일과 명세

| 파일 | 덮는 명세 |
|---|---|
| `fake.ts` | 두 화면 세계 + 한마디 가짜 |
| `helpers.ts` | 공개 이름, 질문·본문, 보이는 장, 4줄·흐림 재기 |
| `list-card.e2e.ts` | 목록 입력 줄 0(끝까지 내려도), 카드 안 링크·다른 단추 없음, "더 읽기"·"접기"·"크게 보기"·"한마디 보기"·"펼치기" 없음, 카드 이름·질문 단추 48, 4줄 + 흐림, 짧은 답은 안 잘림, 띠 = 최신 한마디·쓴 사람·날짜 없음·› 오른쪽 아래·원 없음, 한마디 0 → 띠 없음·"열기" 없음·오른쪽 아래 장식 › 하나·띠 높이(28 이상)만큼 낮음·접근 이름 그대로·접근성 트리에 ›·"열기" 없음, "(나)", 개수 없음(3개), 불러오는 중 띠 없음 → 받으면 띠가 생기고 다음 카드가 그만큼 밀림, 카드 네 곳 누름 + 띠 없는 카드의 오른쪽 아래 › 누름 → 같은 장, 평평한 카드 |
| `one-page.e2e.ts` | 본문 전체·한마디 전체(최신순)·입력 줄 하나, 접지 않음, 한마디 0 → 자리·빈 문장 없음·입력 있음, 쪽 수·끝 장 줄 없음, 한 장 머리, 앞·뒤 순서·돌지 않음(→ 키 포함), 가운데 카드에서 시작, 답 하나 → 단추 없음, 쓸어 넘기기(첫 장에서 앞으로는 그대로), 기록 +1·넘겨도 그대로·주소 그대로, 기기 뒤로 → 닫힘 → 한 번 더 → 앞 화면, ← = 기기 뒤로, 연 때의 자리(← / 기기 뒤로), 넘긴 뒤 닫으면 마지막 장 카드가 화면 안·초점, 초점(머리 → 카드), `aria-modal`, 새로 고침 → 목록 맨 위, 쓰기 → 맨 위·토스트·비움·`POST` 그 답 하나 → 띠에 새 한마디 "(나)", 넘긴 장에 쓰기 → 그 답, 내 최신 한마디 지우기 → 띠 다음 한마디 |
| `loading.e2e.ts` | 답마다 `GET` 한 번, 한 장 열고 넘겨도 다시 안 부름, 화면 + 400px만 먼저·내려가면 한 번씩, 한 장에서 안 부른 답으로 넘기면 한 번, 불러오는 중에 열면 같은 요청을 기다림(입력 줄은 쓸 수 있음), 요청은 그 시즌 답 id에만 |
| `failure.e2e.ts` | 다섯 답 실패 → 줄 하나·단추 하나·문장 하나·첫 카드 위·카드는 "열기"·열림, 실패 0 → 줄 없음, 다시 시도 → 실패한 답만·줄 사라짐, 다시 부르는 동안 줄 남음·두 번 안 보냄, 또 실패 → 줄 남음, 403·404 → 줄 없음·"열기"·한 장 `GONE_LINE`·다시 시도 없음, 409 `not_revealed`·끊김 → 실패, 다시 시도 404 → 줄 사라짐·"열기", 줄이 생겨도 보던 카드 그대로, 한 장 실패 → 한 줄·그 답만 다시·목록 줄도 사라짐, 쓰기 503 → 입력 위 alert·글 남음, 429 → status·숫자 없음·글 남음·쓰기 켜짐, 여러 401 → `/` 한 번 |
| `diary.e2e.ts` | 공개 전·지운 시즌 → `GET` 0·"열기"·한 장 입력 줄 없음(넘겨도), 보관·지운 질문 → 그 답만 `GET` 0·입력 없음·다른 답은 있음, 나만 보는 답 → 표시·미리보기·입력, 닫힌 시즌 → 미리보기·입력, 혼자 시즌(공개 후) → 내 한마디·입력·"숨긴 한마디 보기" 없음, 숨긴 한마디는 미리보기 아님(숨긴 것만이면 "열기"), 한 장에서 숨기면 띠가 다음 것, 카드 ⋯ → 메뉴만(한 장 안 열림), 한 장 ⋯, 한 장에서 지우기 → 닫힘·카드 빠짐·다음 카드 화면 안, 한 장에서 나만 보기 → 열린 채·표시·`GET` 다시 안 함 |
| `draft.e2e.ts` | 쓰던 글(Q11-568a, planner 문장 62–76): 넘기고 돌아오면 그 답의 글·넘어간 장은 빈 줄·두 답이 각자 제 글, 닫았다 같은 답을 열면 남음·다른 답에 안 감, 보내기 성공은 그 답만 비움, 5xx·429는 남김, 기기 저장소에 없음, 새로 고침이면 버림, 머리 ←로 떠났다가 앱 안 길로 돌아오면 버림·확인 창 없음, 401 뒤 다시 로그인하면 빈 줄. 77(넘겨보기 그대로)은 `../hanmadi`·`../flow-03-flip`가 그대로 본다. 78(12/25 새 한마디 점 없음)은 점의 공개 이름이 없어 보지 않는다 |
| `wide.e2e.ts` | 1280: 카드·한 장 머리·장의 질문·입력 줄이 가운데 칸(`../center-column/helpers.ts`) 안 |
| `one-page-hanmadi.e2e.ts` (#590 2) | 한 장의 한마디 최소 확인: 한마디 줄 얼굴·닉네임·글·서울 날짜(UTC 자정 경계 포함), 빈 칸·공백·탭·전각 공백 → 쓰기 막힘·요청 0, 키보드 205자 → 200자·정확히 200자를 보냄, 붙여 넣기 201자 → 200자 이하, 끊긴 뒤 다시 누름 → 한마디 하나, 429 `Retry-After: 37` → 화면 어디에도 "37" 없음, 48px·13px·16px(입력칸)·axe(한마디 있음, 불러오기 실패, 쓰기 실패), 방문자(남의 아지트)에게 숨기기·"숨긴 한마디 보기"·"다시 보이기" 없음·내 한마디는 지우기만·숨겨진 내 한마디도 그대로. 앞 판 `../azit-hanmadi`의 `view`·`write`·`failure`·`principles`(test.skip)를 대신해 그 넷은 지웠다(아래) |
| `card-comments-load.test.ts` (#590 댓글) | `CardComments.load`가 5xx·끊김(0)·409·예외 뒤에도 다시 부름, 두 번 실패해도 셋째 부름이 나감, 다시 부르는 동안 요청 하나. 이음매는 `src/lib/features/answer/comments.test.ts`와 같다(`loadComments` 모의) |
| `height.e2e.ts` (#587, 12-21 #644로 고침) | flows 11 "높이 규칙"을 12-21 대표 "밀림 받아들이기"로 고친 것: 한마디 `GET`을 붙잡고(요청이 닿음·띠 없음·응답 0을 먼저 단언) 바로 잰 뒤 놓고 다시 잰다. 빈 목록·한마디 하나씩·섞임(짝수 번째 답만) → 미리보기를 받은 카드만 띠만큼(28 이상, 모두 같은 값) 커지고, 받지 않은 카드는 그대로, 카드 i는 위 카드들이 커진 합만큼 내려가고, 문서는 커진 합만큼 는다. 403·404 → 카드·문서 그대로. 긴 미리보기(200자, 공백 없는 글) → 띠 높이가 짧은 미리보기 카드와 같음·띠 글 한 줄·`text-overflow: ellipsis`·잘림. 한 장에서 쓰기·지우기: 한마디 없던 카드는 띠가 생겨 커지고 지우면 처음 높이, 미리보기가 있던 카드는 내 한마디 "(나)"가 미리보기가 되어도·지워도 그대로. 다이어리에서 하나뿐인 미리보기 숨기기 → 띠만큼 작아짐, 다시 보이기 → 처음 높이. 한 장에서 쓰고 닫음 → 돌아온 자리 1px 안. 실패 줄 생김: 맨 위 → 카드 높이 그대로·줄 높이 + 아래 여백(첫 카드 위 끝 − 줄 위 끝)만큼 내려감, 내려 본 채 → 보던 카드 위치·높이 그대로. 실패 줄 사라짐(다시 시도 성공): 맨 위 → 같은 만큼 올라감, 내려 본 채 → 보던 카드 그대로(보던 카드 아래에 문서가 400px 넘게 남게 둔다. 문서 끝이면 스크롤이 저절로 줄어 변화를 가린다) |
| `has-comments.e2e.ts` (Q11-590a) | 질문 단추 설명: 미리보기 있음 → 설명 "한마디 있음"·이름은 질문 글 그대로, 한마디 0·모두 숨김(다이어리)·불러오는 중·실패·403·404·아직 부르지 않음 → `aria-describedby` 없음, 받으면 붙음, 첫 한마디 쓰기 → 붙음·지우기 → 뗌, 숨기기(다이어리) → 뗌, 새 최근 한마디 → 그대로. 카드·띠·단추에 `aria-live`·`role=status` 없음, 미리보기 글은 `aria-hidden` 띠 안, 카드 이름 "12월 1일에 남긴 답" 그대로. 구현은 3969b8b |
| `failure.e2e.ts` 더함(#590 3) | 실패 줄은 목록과 함께 스크롤(고정 아님), 끊긴 채 카드를 누름 → 한 장이 열리고 받은 한마디 그대로·다시 부르지 않음, 끊긴 채 안 부른 답까지 넘김 → 한 번 부르고 한 장 실패 한 줄 |
| `draft.e2e.ts` 더함(#590 3) | 보내기 400·403·404·409(not_revealed, nickname_required) → 쓰던 글 남음(넘겼다 돌아와도), 아래 탭으로 떠났다 돌아옴 → 모든 쓰던 글 버림, 남의 아지트 "마당 보기"로 떠났다 돌아옴 → 버림 |
| `diary.e2e.ts` 더함(#590 3, #559 뒤 고침) | 머리 띠 공개일 줄: 꼬리표 "답 받기 멈춤"·"지운 시즌"은 공개일 글과 같은 줄, 공개일 글 뒤. 닫힌 시즌: "마당 보기" 하나가 꼬리표 뒤(같은 줄이면 오른쪽, 아랫줄이면 아래), 오른쪽 끝이 공개일 줄 칸의 오른쪽 끝(1px 안). 지운 시즌: 꼬리표가 줄 끝, "마당 보기" 없음. "한 줄" 단언은 #619(360에서 마당 보기가 아랫줄로 내려감, designer)와 함께 더한다 |

## 앞 판 테스트를 바꾼 것 (#568 acceptance-change)

대표 U1(12-19)과 부딪치는 앞 판 인수 테스트를 같은 커밋에서 고쳤다(구현은 고치지 못한다).

| 파일 | 바꾼 것 | 이유 |
|---|---|---|
| `../azit-hanmadi/surface.ts` | "그 답"을 목록의 article에서 가람 질문 0 답의 **한 장 화면**으로 | 07 "한마디 요청 결과": 한 장 화면에서 "그 답"은 지금 보이는 장. `request-results`·`parity-results`가 한 장에서 돈다 |
| `../azit-hanmadi/{view,write,failure,parity,principles}.e2e.ts` | 파일 첫머리 `test.skip` | 목록에 한마디·입력 줄·답마다 다시 시도가 없다. 같은 규칙은 이 폴더와 `../hanmadi`(같은 부품)가 본다 |
| `../azit-visit/season.e2e.ts` `answer_over_eight_lines_is_folded_…` | `test.skip` | 8줄 "더 읽기"·"접기" → 4줄 흐림 + 한 장 |
| `../diary/list.e2e.ts` `answer_up_to_eight_lines_…`, `answer_over_eight_lines_is_cut_…` | `test.skip` | 같은 이유(6줄 답도 이제 4줄 뒤 흐림) |
| `../azit-hanmadi/parity-results.e2e.ts` | 한 장 밖 알림 수에서 남의 아지트 목록의 미리보기 실패 줄을 뺀다 | GET 실패 때 그 줄은 한 장 뒤 목록에 있는 것이 맞다("미리보기 실패 줄") |
| `../azit-layout/wide.e2e.ts` `season_head_is_painted_only_…` | 800 대신 내릴 수 있는 만큼(200 초과) 내린다 | 카드가 4줄이라 문서가 짧아졌다. 띠(174)를 지나면 확인 목적은 같다 |
| 같은 시험(12-21 #644) | 가람의 긴 답을 셋에서 넷(질문 넷 모두)으로 늘린다. 기준 200은 그대로 | 한마디 없는 카드의 띠가 없어져 내릴 수 있는 거리가 199가 됐다. 기준은 "머리 띠(174)를 지나 ← 줄 고정을 본다"를 지키는 값이라 바꾸지 않고 문서를 늘렸다 |

## 모호한 점

1. **한 장의 ←·앞·뒤 단추 이름**: 명세는 "몸은 `AnswerFlip`과 같다"고만 한다. 테스트는 넘겨보기 이름 "뒤로"·"이전 답"·"다음 답"을 쓴다. 다르게 두면 `helpers.ts`의 `BACK_NAME`·`PREV_NAME`·`NEXT_NAME`만 고친다(PM).
2. **카드 이름의 날짜**: "{날짜}에 남긴 답"의 날짜를 0-16 날짜 규칙(올해 "12월 1일")으로 본다.
3. **4줄의 흐림 34px**: "4줄 끝 아래 34px가 흐려진다"가 4줄 안쪽 아래 34px를 덮는지, 4줄 밖에 34px를 더하는지 모호하다. 그래서 보이는 높이를 3.5–5.1줄로 넓게 받는다.
4. **첫 장·끝 장의 빈 자리**: 단추를 숨김(`visibility: hidden`)으로 두든 없애든 통과한다.
5. **닫기 뒤 기기 뒤로 가기**: "←와 기기 뒤로 가기의 결과는 같다"를 ←로 닫은 뒤 한 번 더 뒤로 가면 앞 화면으로 간다(한 장이 다시 열리지 않는다)로 읽었다.
6. **다이어리 공개 전 안내 한 줄**: 문구가 임시라 보지 않는다.
7. **다이어리 한 장의 지우기 뒤 "다음 카드"**: 지운 카드 다음 카드가 뷰포트 안이면 통과한다.
8. **위 400px 경계**: 카드의 위 끝으로 잰다("화면 아래 400px 안의 카드"를 카드가 그 범위에 걸치면 든다로 읽었다).

## #590 #610 #587 더함 (2026-12-20, test-designer)

- #610: `one-page.e2e.ts`의 기기 뒤로 닫기·← 닫기(두 화면)가 닫은 뒤 300ms 기다리고 주소·한 장 닫힘·`history.length`(연 뒤 값)를 다시 본다. 그다음 뒤로 가기가 앞 화면으로 가는지 보는 원래 단언은 그대로다.
- `../../rules/status-chip.test.ts`: `{#each … tags as x}`의 `{x}`도 상태 칩 글로 읽고 `AnswerListCard`·`AnswerPage`에 칩 클래스·칩 모양 검사를 건다(알약 모양 검사는 둥근 앞·뒤 단추가 있어 넣지 않았다).
- 지운 앞 판 파일: `../azit-hanmadi/view`·`write`·`failure`·`principles.e2e.ts`. 이 폴더 `one-page-hanmadi`·`one-page`·`failure`와 `../hanmadi`(같은 부품)가 대신한다. `parity.e2e.ts`(넘겨보기와 아지트의 한마디 글 목록이 같다)는 대신할 시험이 없어 test.skip 그대로 남겼다.

### Q11-590a

`has-comments.e2e.ts`는 처음 쓸 때(구현 전) "설명이 있다" 쪽 8개가 실패하고 "설명이 없다" 쪽 11개가 통과했다. 3969b8b(frontend-dev) 뒤 모두 통과한다.

### 고쳐진 실패 (#614)

- `one-page-hanmadi.e2e.ts` `a_page_with_a_write_error_line_meets_touch_text_and_axe_rules`는 처음에 axe `color-contrast` 위반으로 실패했다(오류 줄 글자 `#a81b2e`, 바탕 `#16224a`, 2.1:1). 85adfd1(#614)에서 고쳐 통과한다. 429 기다림 줄도 같은 바탕이라 `a_page_with_the_wait_line_after_too_many_requests_meets_touch_text_and_axe_rules`를 더했다.

### 테스트 자체 검증 (2026-12-20, 폐기용 사본에 틀린 구현)

| 변형 | 잡은 시험 |
|---|---|
| ← 닫기에서 `history.back()` 뒤 50ms 늦게 back 한 번 더 | `the_arrow_back…`(두 화면). 바꾸기 전 시험은 12/12 통과(살아남음) |
| ← 닫기에서 back 뒤 100ms 늦게 `history.pushState` / SvelteKit `pushState` | `the_arrow_back…`(두 화면). 바꾸기 전 시험은 12/12 통과 |
| 기록이 되돌려져 닫힐 때 50ms 늦게 back / 100ms 늦게 pushState | 닫기 시험 넷 모두 |
| `AnswerListCard` 칩 클래스 바꿈 / `AnswerPage` 칩에 자기 모양 | `status-chip` 해당 줄 |
| `load()`의 `finally` → `then` / 실패 상태면 다시 안 부름 | `card-comments-load` 2개 / 6개 |
| 한마디 줄 얼굴 뺌, 방문자에게 숨기기, 200 → 201, 공백도 보냄, 끊긴 뒤 두 번 보냄, 429 줄에 "37초", 쓰기 단추 40px, 날짜를 UTC 날로 | `one-page-hanmadi`의 해당 시험 |
| 띠 min-height를 미리보기 있을 때 60px | `height` 받음 둘(두 화면) |
| 실패 줄 보정 없앰 / 맨 위에서도 보정 | `height` 내려 본 채 실패 / 맨 위 실패 |
| 참조 구현(설명 붙임) / 늘 붙임 / 띠에 `aria-live` | `has-comments` 19/19 통과 / 16 실패 / 6 실패 |
| (QA M6) `.pv`의 `white-space: nowrap`·`text-overflow: ellipsis` 지움 | `height` 긴 미리보기 둘(두 화면) |
| (QA M8) `.band:has(.own){min-height:60px}` | `height` `writing_and_deleting_…_my_own_preview`(두 화면) |
| (QA M12) `.pv`에서 `overflow: hidden`만 지움(글이 꺾쇠 위로 넘침, …도 안 그려짐) | `height` 긴 미리보기 둘(두 화면): 미리보기 블록 `overflow-x`가 hidden·clip, 보이는 글 끝이 꺾쇠·카드 오른쪽 끝을 넘지 않음 |
| (QA M9) 실패 줄이 사라질 때 보정 안 함(`lineShown = show;` 뒤 `if (!show) return;`) | `height` `the_failure_line_going_away_while_scrolled_down…`(두 화면, 세 프로젝트). 보던 카드가 문서 끝 근처면 살아남았다(위 표 설명) |
| 실패 줄 `position: sticky` | `the_failure_line_scrolls…` |
| 한 장을 열 때 다시 부름 / 받은 것 없는 답을 한 장에서 안 부름 | 끊긴 채 누름 둘 |
| 쓰던 글을 모듈 Map에 둠(떠나도 남음) | 아래 탭·마당 보기 |
| 4xx 거절에 쓰던 글 비움 | 400·403·404·409 둘 |
| 꼬리표를 공개일 글 앞에 | 머리 띠 꼬리표 둘 |

### 모호한 점 (#590)

9. **다이어리를 다시 불러 답이 없어지면 그 답의 쓰던 글을 버림**: 시험하지 않았다. 없어진 답 id는 화면에 다시 나오지 않아(지운 답은 돌아오지 않는다) 그 답의 쓰던 글이 남았는지 밖에서 볼 길이 없다. 다른 답으로 옮겨 가지 않는 것은 `a_draft_survives_closing_and_reopening_but_does_not_go_to_another_answer`가 본다.
10. **끊긴 채 카드를 누름**: 끊김은 가짜의 연결 끊기(`abort`)로 흉내 냈다(`page.context().setOffline`은 쓰지 않았다).
11. **요청 함수가 예외를 던짐**: 명세는 "끊김"을 실패로 둔다. 요청 함수가 응답 대신 예외를 던질 때 상태가 "불러오기 실패"여야 하는지는 적혀 있지 않다. `card-comments-load`는 다시 부를 수 있는지만 본다.
12. **axe 규칙**: 한 장 화면에서 `color-contrast`, `button-name`, `label`, `list`, `listitem`, `aria-*`, `nested-interactive`만 돌린다(`web-client-rules.md` 1-3은 `color-contrast`만 정한다).

## 12-21 #644 바꿈 (test-designer, 2026-12-21)

대표 원문(12-21 #644): 3번 "카드열기는 안b가 좋은데, 댓글 없을 때 화살표도 가운데가 아니라 아래쪽 우측에 위치.", 4번 "한마디는 4-fix". PM 질문 "한마디가 늦게 와서 카드가 커지면 아래 카드가 밀림, #587 약속과 부딪침"에 대표 답 "밀림 받아들이기".

- `helpers.ts`: `OPEN_WORD`는 이제 "없어야 하는 글자"다. `cardCorner`(카드 오른쪽 꺾쇠 후보를 잰다), `expectNoBand`(띠 없음: "열기"·미리보기 글·"(나)" 없음, 오른쪽 아래 장식 › 하나), `expectBand`(미리보기 글, "열기" 없음, 띠 안 › 오른쪽 아래·장식·원 없음)를 더했다. `toContainText(OPEN_WORD)` 자리는 모두 `expectNoBand`로 바꿨다(`diary`, `failure`, `has-comments`, `one-page`, `height`).
- 이름을 바꾼 시험: `the_band_says_open_when_the_answer_has_no_comment` → `a_card_without_comments_has_no_band_and_only_a_decorative_arrow_at_the_bottom_right`, `while_comments_load_the_band_says_open_and_the_next_card_does_not_move` → `while_comments_load_the_card_has_no_band_and_the_arriving_preview_pushes_the_next_card_down_by_its_band`, `a_retry_answered_with_404_leaves_the_failures_and_the_card_says_open` → `…_and_the_card_has_no_band`, `receiving_comments_{kind}_changes_neither_card_heights_nor_the_document_height` → `receiving_comments_{kind}_grows_only_the_cards_with_a_preview_by_one_band_and_pushes_the_rest_by_that_much`, `a_long_preview_{id}_stays_one_line_with_an_ellipsis_and_keeps_the_card_height` → `…_and_its_band_is_as_tall_as_a_short_one`, `writing_and_deleting_on_a_page_keep_the_card_height_including_my_own_preview` → `writing_and_deleting_on_a_page_add_or_remove_the_band_only_when_a_preview_appears_or_goes`, `hiding_and_unhiding_the_preview_comment_keep_the_card_height` → `hiding_the_only_preview_removes_the_band_and_unhiding_brings_back_the_same_height`.
- 그대로 지키는 높이 약속: 불러오기 실패(카드 높이 그대로, 줄 높이 + 여백만큼 내려감), 줄이 생기거나 사라짐(맨 위 / 내려 본 채), 한 장을 닫고 돌아온 자리, 본문 4줄 흐림, 띠 글 한 줄·말줄임.
- `one-page-hanmadi.e2e.ts` 더함: `a_comment_line_keeps_twelve_pixels_between_the_face_and_the_text_and_the_input_and_send_are_pills`(얼굴 칸 오른쪽 끝 → 닉네임 글 왼쪽 끝 12±1px, 입력칸·쓰기 단추 또는 감싼 칸의 둥글기 ≥ 높이의 반).
- 결과(f3c03ce 위, chromium-390·webkit-390): 이 폴더·`diary`·`azit-layout`·`azit-tab`·`hanmadi` 모두 통과.
- 자체 검증(폐기용 사본 `/tmp`에 틀린 구현을 넣고 chromium-390):

| 변형(사본 구현) | 잡은 시험 |
|---|---|
| 한마디 없는 카드에 "열기" 띠를 되살림 | 이 폴더 53개 실패(`expectNoBand`: "열기" 글자) |
| 한마디 없는 카드의 › 를 세로 가운데로(`top: 50%`) | 53개 실패(꺾쇠 세로 가운데 0.46–0.48) |
| 한마디 없는 카드에 글 없는 빈 띠(52px)를 남김 | 17개 실패(`height` 받음·긴 미리보기·쓰기 "띠가 생겨 커진다", `list-card` 띠 높이만큼 낮음·› 누름) |
| 띠 안 ›에 원(2px 테두리, 50%) | `list-card` 6개(띠 있는 카드 셋 × 두 화면) |
| `--sp-3`·`--r-pill` 정의를 지움 | `one-page-hanmadi` 얼굴–글 0px(두 화면) |
| `--r-pill`만 지움 | `one-page-hanmadi` 입력칸 알약 아님(두 화면) |
| (azit-tab) 머리 글을 "아지트"로 | `the_azit_tab_head_reads_my_azit`, `bookshelf_scene_hides_the_head_…` |
| (azit-tab) 앞 판 `Room.svelte`(노란 `rect` + 깜박임) | 빛 테두리 시험 넷(첫 책장·도착 × 움직임 줄이기 켬·끔) |

### 모호한 점 (#644)

13. **띠 없는 카드의 › 원**: 대표 문장은 "띠 안 ›는 원 없음"만 정한다. 띠 없는 카드의 › 에 원이 있어도 되는지는 정하지 않아 보지 않는다.
14. **"오른쪽 아래"의 값**: 시안 값이 없어 카드 높이 75% 아래, 아래·오른쪽 끝에서 32px 안으로 본다.
15. **띠 높이 하한 28**: flows 11 "카드 아래 띠 × 받음"의 사람 아이콘 28을 하한으로 쓴다. 띠 높이 값 자체는 보지 않는다.
