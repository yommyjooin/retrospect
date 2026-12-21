> 독자: frontend-dev(구현), qa-reviewer, PM. 작성: test-designer(이슈 #511), 2026-12-17. 상태: 구현 전(지금 실패한다). 2026-12-17 #546 #545(한마디 요청 결과)로 `request-results`·`parity-results`를 더하고 오류 줄 자리를 "위"로 좁힘.

> **#568 acceptance-change(2026-12-19, test-designer)**: 대표 U1(12-19)로 시즌 안 목록에는 한마디 목록·입력 줄·답마다 "다시 시도하기"가 없다. 카드를 누르면 한 장 화면이다. 그래서 `view`·`write`·`failure`·`parity`·`principles`는 파일 첫머리 `test.skip`으로 멈췄다. **#590(2026-12-20)**: `view`·`write`·`failure`·`principles`는 지웠다. `../season-view/one-page-hanmadi.e2e.ts`가 한 장 화면에서 대신한다. `parity`는 skip 그대로 남았다. `surface.ts`는 가람 질문 0 답의 **한 장 화면**을 가리키도록 바꿨다. 그래서 `request-results`·`parity-results`(07 "한마디 요청 결과" 표)는 한 장 화면에서 그대로 돈다. `access`는 그대로다. 새 규칙은 `../season-view/README.md`.

# 인수 테스트: 남의 아지트 시즌 안 화면의 한마디(`/azit/{닉네임}/{초대 코드}`)

이 폴더의 파일은 구현이 고치지 않는다. 테스트가 틀렸다고 생각하면 고치지 말고 보고한다(`docs/engineering/testing.md`).

대표 결정(12-17, 원문): "남의 아지트에서 그 사람 답 볼 때, 거기서 바로 한마디 쓸 수 있게 한다. 이건 12/25 이전."

명세: `docs/design/flows/11-azit-diary.md` "남의 아지트 [12/25 "최대한 M2", 초안 12-17]"(경계 표 "한마디 요청 결과(모든 응답)"(12-17 #546 #545), 자리 표 "시즌 안 화면"·"한마디 불러오기"·"한마디 순서"·"쓰기 줄", 경계 표 "쓰기 중 방문 불가로 바뀜"·"쓰기 실패"·"요청 수"·"숨긴 한마디"·"두 기기"·"`401`"), `docs/design/flows/07-after-reveal.md` "한마디" 표·경계 표·"최소 범위 [12/25] (#481)", `design/current/azit-room-1216.md` "4. 남의 아지트 시즌 안 (X-4)".
계약: `contracts/comments.md`(GET·POST·DELETE, 검사 순서, 오류 코드, 최신순), `contracts/azits.md`(방문 불가 `404`), `contracts/answers.md` `GET /invites/{code}/answers`의 `author_nickname`(#501). 새 서버 계약은 없다.

범위 밖: 답장(1/8 뒤), 아지트 공개 끄기(경계 "끈 뒤 한마디"는 끄기가 생기면 다시 본다), 들어가는 길 ②③, 한마디 모음, 닉네임 없는 시즌 주인의 쓰기 화면.

## 실행

| 명령(`web/`) | 하는 일 |
|---|---|
| `npx playwright test tests/acceptance/azit-hanmadi --project=chromium-390 --project=chromium-360 --project=webkit-390` | 이 폴더 e2e |

- `playwright.config.ts`의 `testMatch`(`acceptance/**/*.e2e.ts`)가 이 폴더를 이미 줍는다. 프로젝트는 설정의 셋(chromium-360, chromium-390, webkit-390) 그대로다.
- 화면이 없으면 테스트마다 기다림 한도까지 기다린다. 확인할 때는 `--timeout=15000`이 빠르다. 다른 작업과 같이 돌리면 `PW_PORT=<포트>`.
- 테스트 자체 검증(2026-12-17 #546 #545): `../hanmadi/README.md` "테스트 방식"의 같은 날 줄. 지금 구현에서 이 폴더의 새 테스트 중 실패: 아지트 쪽 GET 403·404 넷, POST 403·404 둘, 429, 401 넷, parity `delete_401`(아지트에서 지우기 401 뒤 알림 글이 그 답 밖에 하나 더 있음)·`after_a_401_both_screens_go_to_the_same_address`.
- CI 목록(`ci.yml` web-e2e `playwright test --list`, `tests/rules/ci-steps.test.ts`)에 이 폴더의 e2e 넷(`access`, `parity`, `request-results`, `parity-results`)이 있다(#590에서 지운 넷을 뺐다).

## 테스트 방식

- 새 가짜를 만들지 않는다. `fake.ts`의 `installAzitHanmadi`가 셋을 겹친다:
  1. 흐름 03 ①의 가짜(`../flow-03/fake-api.ts` `installApi`): 시즌·요약·답 목록·보는 계정. 넘겨보기 테스트와 같은 세계다(털실 = 나, 가람·하늘·눈오리·다온, 주인 솔방울, 초대 코드 `7K3M-Q9TD`, 지금 = 서울 2026-12-26 12:00).
  2. 한마디 가짜(`../hanmadi/fake-comments.ts` `installComments`): 한마디 경로 넷을 계약 검사 순서대로. 답·시즌 상태는 1에서 읽는다(`api.makePrivate`가 다음 요청부터 판정에 든다).
  3. 남의 아지트 가짜(`../azit-visit/fake-api.ts`의 `FakeApi`): `GET /azits/{nickname}`과 `GET /me/azit`·`/me/diary`·`/seasons`. 아지트 주인은 기본으로 가람·하늘·눈오리이고, 셋 다 이 시즌을 나와 함께했다.
  그리고 answers 계약 #501 `author_nickname` 거르기를 1의 답 목록 응답 위에 더한다(1은 거르기를 모른다. 범위는 1이 이미 적용한다).
  기존 가짜 파일은 고치지 않았다. 그래서 `azit-visit`·`hanmadi` 테스트에 영향이 없다.
- 같은 세계라서 넘겨보기 카드와 아지트 시즌 안 화면을 한 테스트 안에서 견준다(`parity.e2e.ts`).
- 아지트 주인 O = 가람. 시즌 안 화면에는 가람의 답 둘(질문 0, 질문 1)이 `article`로 있다(azit-visit 공개 이름).
- 시험 한마디는 `../hanmadi/scenarios.ts`(`othersOnGaram`, `withMineOnGaram(hidden)`, `manyMineOnGaram`, `rateLimitedByMe`)와 이 폴더 `helpers.ts`(`onGaramQ1`: 가람 질문 1 답에 둘, `hiddenOthersOnGaramQ0`: 가람이 숨긴 하늘의 한마디)다. 가짜는 목록을 최신순으로 준다. 화면은 받은 순서를 바꾸지 않는다.
- 거절·실패 안내 문구는 "류"(content-writer #485 미정)다. 글을 단정하지 않고 알림(`role="status"`·`alert`)에 새 글이 뜨는지, 자리, 숫자 없음만 본다(hanmadi와 같다).
- 성질: `view.e2e.ts`의 fast-check 5회. 어떤 한마디 묶음(같은 시각 포함)이 와도 화면 순서 = 서버 순서(`created_at` 내림차순, 같으면 `id` 내림차순).

## 구현이 맞춰야 할 공개 이름

새 셀렉터·문구는 없다. 한마디 셀렉터·문구는 `../hanmadi/README.md` 표 그대로다. 다른 점은 찾는 범위 하나다: 넘겨보기는 넘겨보기 화면 안, 여기서는 **그 답의 `article` 안**이다.

| 요소 | 셀렉터 | 근거 |
|---|---|---|
| O의 답 | `article`, 안에 질문 글과 본문(azit-visit 그대로) | flows 11 자리 표 "시즌 안 화면" |
| 그 답의 한마디 목록 | 그 `article` 안 `role="list"`, 이름 정확히 "한마디". 한마디 하나 = `listitem` 하나. 최신순(서버 순서 그대로). 한마디가 없으면 목록이 없어도 된다(`listitem` 0개). 빈 상태 문장 없음 | hanmadi "한마디 목록", flows 7 "남의 카드 × 한마디 없음" |
| 한마디 줄 | 쓴 사람 닉네임, 본문, 서울 "12월 N일", 얼굴 그림(줄 안 `svg`·`img`·`canvas`·`[role=img]` 하나 이상. 이름은 보지 않는다) | flows 11 "쓴 사람 아이콘·닉네임·날짜", flows 7 "한마디 한 줄의 모양" |
| 내가 쓴 한마디 | `{닉네임}(나)`, 줄 안 버튼 이름에 "지우기". 남의 것에는 둘 다 없다 | hanmadi "내가 쓴 것" |
| 쓰기 줄 | 그 `article` 안 `<input type="text">`, `placeholder` 정확히 `가람님에게 한마디`, `enterkeyhint="send"`, `autocomplete="off"`, 높이 48(±0.5). 답마다 하나(답 둘 = 입력 둘). 답 본문보다 아래 | flows 11 "쓰기 줄"(답마다), X-4, hanmadi "입력 줄" |
| 쓰기 | 그 `article` 안 버튼 정확히 "쓰기". 비었거나 공백만이면 `disabled`, 보내는 중에도. Enter도 쓰기 | hanmadi "쓰기" |
| 200자 | 키보드 205자 → 200자, 붙여 넣기 201자 → 200자 이하. 정확히 200자는 보낸다 | flows 7 "길이" |
| 쓴 뒤 | 토스트(`role="status"`) 정확히 "한마디를 썼어요", 그 답 목록 맨 위, 입력 비움. 다른 답 목록·입력 줄은 그대로. `POST /answers/{그 답 id}/comments` 한 번 | flows 11 "보내면 그 답 아래 맨 위", flows 7 "쓰기 성공" |
| 지우기 확인 시트 | `role="dialog"` 안 이름 정확히 "지우기"인 버튼. Esc면 지우지 않는다. 실패(500)면 시트 안 글이 늘어난다. 서버 `404`(다른 기기에서 이미 지움)면 목록에서 빼고 `role="alert"` 글이 없다 | hanmadi, flows 7 경계 "두 기기 × 같은 한마디를 둘 다 지움" |
| 불러오기 실패 | 그 `article` 안 버튼 정확히 "다시 시도하기". 답 본문·입력 줄은 그대로. 다른 답의 목록은 그대로. 누르면 다시 `GET` | flows 7 "한마디 불러오기 실패" |
| 쓰기 실패·429 | 그 `article` 안 오류 줄, 입력칸 **위** 120px 안(아래는 실패). 쓰기 실패(`POST` 5xx·끊김·400·409 `not_revealed`)는 `role="alert"`, 429는 `role="status"`(alert 없음). 쓴 글 남음, "쓰기" 그대로, "다시 보내기" 버튼 없음, 다시 누르면 다시 보냄. 429는 글에 숫자·"초"·"개" 없음, `Retry-After`(37) 안 보임 | flows 7 "한마디 요청 결과", flows 11 "쓰기 실패"(12-17 #546), system.md 8-5 |
| 쓰기 거절 | `403 not_participant`·`404` → 입력칸 위 `role="alert"` 줄에 `GONE_LINE`, 토스트 없음, 쓴 글 남음, "쓰기" 켜짐, `GET` 다시 안 부름. `409 nickname_required` → 새 알림 글, 쓴 글 남음 | flows 11 "쓰기 거절"(12-17 #546), flows 7 표 |
| 읽을 수 없게 된 답 | 한마디 `GET` `404`·`403` → 그 `article` 안 `GONE_LINE` 글, "다시 시도하기" 없음, 한마디 줄 없음, 답 본문·입력 줄 그대로(❓Q7-546a A) | flows 11 "한마디 불러오기 `404`·`403`" |
| 세션 끝 | 한마디 `GET`·`POST`·`DELETE` 401 → `/`로 한 번, 토스트·alert 없음, `POST` 뒤 기기 저장소에 글 없음·다시 로그인해 열면 입력칸 빔, `DELETE` 뒤 시트 닫힘·`DELETE` 한 번. 두 답이 함께 401이어도 한 번 | flows 11 "`401`" 줄(12-17 #545) |
| 두 화면 같음 | 같은 경우(GET 404·403·409·503·401, POST 503·400·404·403·429·401, DELETE 401)에 넘겨보기와 아지트의 결과 요약(가는 주소, `GONE_LINE`, 다시 시도, 목록, 본문, 입력·쓴 글·쓰기, 위 줄 역할, 아래 줄, 토스트, 시트, 다시 보내기)이 같다 | flows 7 "같은 응답이면 두 화면이 같은 모양", flows 11 표 |
| 숨기기 없음 | 숨기기·"숨긴 한마디 보기"·"다시 보이기" 버튼이 화면에 없다. 내가 쓴 숨겨진 한마디는 그대로, "숨" 글 없음 | flows 11 "숨긴 한마디", 계약 `is_hidden` |
| 내 답 입력 줄 없음 | "내 답에 한마디" 자리표시가 없다(시즌 안 화면은 O의 답만) | flows 11 자리 표 |
| 개수 | 그 답의 글·라벨에 "한마디 N"·"N개"가 없고, 날짜를 뺀 글에 개수 숫자가 따로 없다. 진행 막대 없음 | flows 7 "개수", 원칙 |
| 요청 | `GET /answers/{id}/comments`는 O의 답 id에만(남의 답 id에는 없다). 로그인 전·함께하지 않은 사람·답 목록 `404`·O의 답 없음 → 한마디 경로 요청 0번 | flows 11 "한마디 불러오기", 계약 |

## 파일과 명세

| 파일 | 덮는 명세 |
|---|---|
| `fake.ts` | 가짜 셋 겹치기, `author_nickname` 거르기 |
| `helpers.ts` | article 범위 셀렉터(hanmadi 이름 그대로), 오류 줄 자리, 시험 한마디 |
| ~~`view.e2e.ts`~~ | #590에서 지움(`../season-view/one-page-hanmadi.e2e.ts`) |
| ~~`write.e2e.ts`~~ | #590에서 지움(`../season-view/one-page-hanmadi.e2e.ts`) |
| ~~`failure.e2e.ts`~~ | #590에서 지움(`../season-view/one-page-hanmadi.e2e.ts`) |
| `access.e2e.ts` | 로그인 전 → `/`·한마디 요청 없음, 함께하지 않은 사람·답 목록 404 → 답 본문·입력 줄·목록·요청 없음, O의 답 없음(빈 상태) → 입력 줄·요청 없음, 남의 답에 달린 한마디는 없음·요청 없음 |
| `surface.ts` | 이 화면을 `../hanmadi/surface.ts`의 `Surface`로(`azitSurface`) |
| `request-results.e2e.ts` | `../hanmadi/request-results.ts`의 같은 테스트를 이 화면에 + 두 답이 함께 GET 401 |
| `parity-results.e2e.ts` | 같은 응답에 두 화면 결과 요약이 같다, 401 뒤 두 화면이 같은 주소로 간다 |
| `parity.e2e.ts` | 같은 세계에서 넘겨보기 카드와 아지트 화면의 두 답 한마디 글 목록이 같다, 아지트에서 쓴 한마디가 넘겨보기 카드 맨 위 |
| ~~`principles.e2e.ts`~~ | #590에서 지움(`../season-view/one-page-hanmadi.e2e.ts`) |

## 모호한 점

1. **쓰기 줄 자리**: flows 11 "답마다 한 줄"과 X-4 "답마다 아래에 쓰기 줄"을 따라 답마다 하나, 그 답의 `article` 안으로 본다. 2026-12-16 시안(V-1, V-2) "맨 아래에 한마디 쓰기 줄"은 6차 X-4가 덮었다고 본다. 화면 맨 아래 하나로 바꾸면 `write.e2e.ts` 첫 테스트와 대부분이 실패한다.
2. **한마디 목록·쓰기 줄이 `article` 안인가**: 명세는 "그 답의 한마디"라고만 한다. 테스트는 답과 한마디를 잇는 방법으로 `article` 안을 고른다. 밖에 두면(형제 요소) 거의 모든 테스트가 실패한다. 다르게 두려면 PM이 `helpers.ts`의 `listIn`·`inputIn`·`sendIn`·`retryIn` 범위만 고친다.
3. ~~쓰기 실패 오류 줄의 위·아래~~ 답이 됨(12-17 #546): flows 11 "쓰기 실패"가 "그 답의 입력 줄 위 오류 줄, 따로 버튼 없음"으로 바뀌었다. `helpers.ts`의 `expectErrorLineAbove`는 위 120px 안만 받는다(옛 `expectErrorLineNextTo`).
4. ~~쓰기 거절(403·404·409)의 안내 자리~~ 답이 됨(12-17 #546): 입력 줄 위 오류 줄(`role="alert"`), 토스트 없음. 403·404 문장은 `GONE_LINE`. `409 nickname_required`도 같은 자리지만(flows 7 표) 이 화면에 닿는 길이 없어(닉네임 없는 시즌 주인) `failure.e2e.ts`의 느슨한 검사만 둔다.
5. ~~답 목록은 보였는데 한마디 `GET`이 `403`·`409`·`404`를 줄 때~~ 답이 됨(12-17 #546): `404`·`403`은 `GONE_LINE` 한 줄(다시 시도 없음, 본문·입력 줄 그대로), `409 not_revealed`는 서버 오류와 같은 한 줄 + "다시 시도하기". 다음 부르기의 방문 불가는 보지 않는다. 목록이 있던 답에서 다시 부른 `GET`이 404인 경우는 이 화면에 다시 부르는 길이 없어 보지 않는다(hanmadi 모호한 점 23).
6. **함께하지 않은 사람·답 목록 `404`의 화면**: azit-visit 모호한 점 4와 같다. 테스트는 답 본문·입력 줄·한마디 목록·한마디 요청이 없는 것만 본다. "방문 불가" 한 줄인지 "빈 상태"인지는 보지 않는다. 계약상 함께하지 않은 사람의 답 목록은 `404`가 아니라 `200` 빈 목록이다(answers 범위). 아지트 조회는 `404`다.
7. **한마디 줄의 얼굴**: 이름(접근 가능한 이름)이 정해지지 않았다. 그림 요소가 줄 안에 있는지만 본다. hanmadi는 얼굴을 보지 않았으므로, 같은 부품을 쓰면 넘겨보기 카드에도 얼굴이 생긴다(flows 7 "한마디 한 줄의 모양"과 맞다).
8. **`404` 지우기(다른 기기에서 이미 지움)**: flows 7 경계 표 규칙이다. hanmadi 폴더에는 이 테스트가 없다. 같은 부품이라 넘겨보기에서도 같아야 한다.
9. **쓴 뒤 새 한마디가 화면 안에 들어오는가**: 넘겨보기는 "목록을 맨 위로 올림"이다. 아지트 시즌 안 화면은 목록이 카드 안 스크롤이 아닐 수 있어 보지 않는다.
10. **설계 문서 X-4 "내 답에는 쓰기 줄을 두지 않는다(서버 409 own_answer)"**: 12-17 계약이 `own_answer`를 없앴다. 시즌 안 화면은 O의 답만 보이므로 이 줄은 이 화면에 걸리지 않는다. 문서 정리는 designer 몫.
11. **(12-17 #545) 두 답이 함께 401**: 테스트는 두 답의 한마디 `GET`이 800ms 안에 둘 다 나간다고 본다(답마다 부른다, 자리 표 "한마디 불러오기"). 화면이 한 답씩 차례로 부르면 둘째 요청이 나가기 전에 첫 주소로 가서 "GET 2번" 기다림에서 실패한다. 그때는 PM이 이 테스트의 기다림만 뺀다.
