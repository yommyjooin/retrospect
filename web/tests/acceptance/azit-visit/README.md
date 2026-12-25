> 독자: frontend-dev(구현), qa-reviewer, PM. 작성: test-designer(이슈 #501 단계 A 웹), 2026-12-17. 상태: 구현 전(지금 실패한다).

# 인수 테스트: 남의 아지트(`/azit/{닉네임}`, `/azit/{닉네임}/{초대 코드}`)

이 폴더의 파일은 구현이 고치지 않는다. 테스트가 틀렸다고 생각하면 고치지 말고 보고한다(`docs/engineering/testing.md`).

명세: `docs/design/flows/11-azit-diary.md` "남의 아지트 [12/25 "최대한 M2", 초안 12-17]"(상태 이름, 들어가는 길, 주소, 화면 순서, 자리 표, 서버가 내려주는 것과 숨기는 것, 경계), "첫 책장" 표 "남의 아지트" 줄, "12/25 아지트 탭 화면"(기념품 이름), "기념품이 빠지는 지우기"(조건 표).
계약: `contracts/azits.md`(`GET /azits/{nickname}`, `GET /me/azit`, `Keepsake`·`MyKeepsake`·`JointSeason`, 방문 불가 `404`, 페이지 나누기), `contracts/answers.md` `GET /invites/{code}/answers`의 `author_nickname`(#501), `GET /invites/{code}/summary`, `contracts/seasons.md` `InviteSeason`·"질문 구역과 순서"(#295). 날짜: `00-common-states.md` 0-16(`../date-rule/date-label.ts`).
PM 범위(이슈 #501, 12-17): 1 주소, 2 방 화면, 3 방문 불가, 4 내 닉네임 → `/diary`, 5 시즌 안 화면, 6 들어가는 길 ①, 7 불러오는 중/실패, 8 모의 API, 9 기념품 빠지는 지우기 순수 함수.

## 실행

| 명령(`web/`) | 하는 일 |
|---|---|
| `npx playwright test tests/acceptance/azit-visit --project=chromium-390 --project=chromium-360 --project=webkit-390` | 이 폴더 e2e(59개 × 3 프로젝트) |
| `npx vitest run tests/acceptance/azit-visit` | 순수 함수(`keepsake-lost.test.ts`)와 모의 API(`mock-azits.test.ts`) |

- CI 목록(`ci.yml` web-e2e `playwright test --list`, `tests/rules/ci-steps.test.ts`)에 `room`, `states`, `season`, `entry`, `principles`를 더해야 한다(PM 몫).
- `../flow-01c/routes.test.ts`의 라우트 id 목록에 `/azit/[nickname]`, `/azit/[nickname]/[code]`를 더했다(acceptance-change, `contracts/client-reports.md` `WEB_ROUTES`).

## 테스트 방식

- 화면 e2e는 서버를 띄우지 않는다. `fake-api.ts`가 `page.route`로 API 주소의 모든 요청을 받는다(다이어리 방식, MSW에 기대지 않는다). 시계 `NOW` = 서울 2026-12-26 12:00, 시간대 `Asia/Seoul`.
- 들어가는 길 ①(`entry.e2e.ts`)만 흐름 03 ① 가짜 API(`../flow-03/fake-api.ts`)와 흐름 02(공개 전) 가짜 API를 쓴다(`read-sheet-people`와 같은 방식).
- 가짜 `GET /azits/{nickname}`: 경로를 URL 디코딩하고 조회 키(정리 → 띄어쓰기 지움 → 소문자, 길이 1–20, 보이지 않는 글자 거절)로 찾는다. 형식 틀림·없는 계정·내 닉네임·함께한 시즌 없음은 모두 같은 `404 {"error": "not_found"}`. `seasons`는 `reveal_at` 내림차순, 같으면 코드 내림차순(Season.id 대신). `limit` 기본 50, 커서 `azit-p{n}`. `seasonsPageMax`로 한 페이지를 줄인다(계약 "최대 `limit`개" 안).
- 가짜 `GET /invites/{code}/answers`: 범위(내 답 + 남의 나만 보는 답이 아닌 답) 안에서 `author_nickname`의 조회 키로 거른다. 여러 번·빈 값·형식 틀림은 `400 invalid_nickname`. 커서 `ans-p{n}`, `answersPageMax`.
- 시나리오는 `api.on('GET /azits/{nickname}' | 'GET /invites/{code}/answers' | …, fn)`으로 덮는다: 늦은 응답, `503`, 끊김, `404`.
- 순수 함수(`keepsake-lost.test.ts`)는 Node vitest다. 모듈 이름을 값으로 두고 불러와 구현 전에도 `npm run check`·`npm run lint`가 막히지 않는다(구현이 없으면 그 파일이 "모듈 없음"으로 실패한다).
- 모의 API(`mock-azits.test.ts`)는 `../flow-04/mock-reveal-question.test.ts`처럼 MSW handlers를 Node에서 부른다. 한 계정·답 없이 볼 수 있는 것만 본다.

## 구현이 맞춰야 할 공개 이름

| 화면 | 요소 | 셀렉터 | 근거 |
|---|---|---|---|
| 주소 | 방 화면 / 시즌 안 화면 | `/azit/{닉네임}` / `/azit/{닉네임}/{초대 코드 보여 주는 형 XXXX-XXXX}`. 테스트는 URL 디코딩한 경로를 본다 | PM 범위 1 |
| 방·시즌 안 | 머리 | 화면 위 100px 안에 O의 닉네임 글. ←는 위 100px 안·왼쪽 1/3 안의 첫 버튼·링크(이름 보지 않음, 다이어리와 같다) | flows 11 자리 표 "머리" |
| 방 | 받은 기념품 | 이름이 기념품 이름(`2026 크리스마스 트리` 류: 해 + (년) + (크리스마스) + 트리)인 `img` 또는 보이는 글 | flows 11 기념품 "글" |
| 방 | 함께한 시즌 줄 | `link`, 접근 가능한 이름에 시즌 이름. 줄 안 글에 공개일(0-16). 누르면 시즌 안 화면 | flows 11 함께한 시즌 목록, 다이어리 시즌 줄과 같은 규칙 |
| 방 | 다음 페이지 | 끝까지 내리면 받거나 버튼 "더 보기"·"더 불러오기"(테스트는 둘 다 받는다) | PM 범위 2 |
| 방 | 불러오는 중 / 실패 | "불러오는 중" 든 글 / "불러오지 못했" 든 글 + 버튼 정확히 "다시 시도하기" | PM 범위 7 |
| 방문 불가 | 한 줄 | "볼 수 없"·"열 수 없"·"들어갈 수 없" 중 하나가 든 글. 닉네임·기념품·시즌 줄·"다시 시도하기" 없음. 이유 말(닉네임, 없는 사람, 함께한 시즌이 없, 탈퇴, 지운 계정, 꺼, 공개 설정, 바꾼) 없음 | PM 범위 3 |
| 시즌 안 | O의 답 | `article`, 안에 질문 글과 본문. 질문 순서 = 요약 `questions` 순서 | 다이어리 시즌 안 부품, flows 11 "답 순서" |
| 시즌 안 | 더 읽기·접기 | 버튼이나 링크 정확히 "더 읽기"(8줄 넘는 본문만) / "접기". 접힌 동안 넘침을 숨긴다 | 다이어리 #480과 같다 |
| 시즌 안 | 빈 상태 | "남긴 답이 없"·"남겨 둔 답이 없" 든 글 + ←. `article`·"다시 시도하기" 없음 | flows 11 "시즌 안 빈 상태" |
| 읽기 시트 [함께한 사람] | 아지트 링크 | 시트 안 `link`, 접근 가능한 이름에 그 사람 닉네임. 사람 줄 펼침 버튼("{닉네임}, 답 목록")과 다른 요소. 내 줄에는 없다 | PM 범위 6 |
| 순수 함수 | 기념품 빠지는 지우기 | `#lib/features/azit/index.ts`의 `keepsakeLostByDeleting(keepsakes: MyKeepsake[], answerId: string)` → `{object_type, year}`(다른 키 더 있어도 됨) 또는 `null`/`undefined`. 입력을 바꾸지 않는다 | PM 범위 9 |

## 문구

content-writer가 정하는 중이라 전체 일치로 보지 않는다. 위 표의 짧은 부분 글만 본다. 문구가 정해져 위 부분 글과 맞지 않으면 PM이 `helpers.ts` 상수를 같은 작업에서 고친다.

## 파일과 명세

| 파일 | 덮는 명세 |
|---|---|
| `room.e2e.ts` | 머리 O 닉네임·←, 받은 기념품(2026·2025), 기념품 없으면 없음, 곧 올 기념품·"받아요"·목록 머리 없음, 시작하기 두 버튼·꾸미기·한마디 없음, 줄마다 이름 + 공개일(같은 해 연도 없음, 다른 해 연도, 서울 새해 경계 1ms), 서버 순서(공개일 늦은 순, 같은 날은 서버 순서 그대로·이름순 아님), 줄에 개수 없음, 줄 → `/azit/O/{코드}`, ←·기기 뒤로 → 방, 다음 페이지(커서 그대로, 한 번씩), `next_cursor` 없으면 한 번, 띄어쓰기 든 닉네임 그대로 요청, 방은 답 목록을 부르지 않음 |
| `states.e2e.ts` | 불러오는 중 한 줄, `503`·끊김 → 한 줄 + "다시 시도하기" → 목록(방문 불가 아님, 기념품·줄 없음), 방문 불가: 한 줄 + ←, 이유 없음, 닉네임·기념품 없음, 모르는 닉네임·함께한 시즌 없음·21자·보이지 않는 글자·알던 사람의 404가 모두 같은 화면, 로그인 전 → `/`(방·시즌 안 주소), 내 닉네임 → `/diary`(#489 `AZIT_TAB_ON` 켜짐이면 `/azit`)·`GET /azits` 부르지 않음 |
| `season.e2e.ts` | 답마다 질문 + 본문, 요약 질문 순서(쓴 순서 아님, 질문 글을 바꿔도 position대로), O의 답 없는 질문 없음, 남의 답·내 답·O의 나만 보는 답 없음, 답 목록 요청마다 `author_nickname` 하나(O의 조회 키), 그 코드의 요약, 답 페이지를 커서로 끝까지, 긴 답 "더 읽기"·그 자리 펼침·"접기", 짧은 답 없음, 머리 O·←, O 답 없음 → 한 줄 + ←·다시 부르지 않음·개수 없음 |
| `entry.e2e.ts` | 공개 후 읽기 시트 [함께한 사람]: 남마다 아지트 링크, 누르면 `/azit/{닉네임}`(띄어쓰기 든 닉네임 포함), 내 줄에 없음, 사람 줄 펼침은 그대로, 기기 뒤로 → 마당. 공개 전 질문 시트 [함께한 사람]: 링크 없음, 눌러도 가지 않음 |
| `principles.e2e.ts` | 48px·13px(방, 시즌 안 긴 답, 시즌 안 빈 상태, 방문 불가, 실패), 개수·진행·점수 없음(방, 시즌 안), fast-check 5회: 어떤 함께한 시즌 목록·기념품이어도 숫자는 이름·날짜·기념품 이름에서만 |
| `keepsake-lost.test.ts` | 빠지는 기념품 = received이고 sole_answer_id가 그 답 id인 항목(여럿 중 고르기, 오브제 유지), 다른 근거 있음(null)·근거 아님·upcoming·빈 목록·id 정확히 일치·입력 안 바꿈, fast-check 300회 성질 |
| `mock-azits.test.ts` | 모의 `GET /me/azit` 키 셋·닉네임·답 없는 주인은 기념품 없음, 모의 `GET /azits/{nickname}` 모르는·내(앞뒤 빈칸 포함)·21자 닉네임이 같은 `404 not_found`, 모의 `author_nickname` 모르는 닉네임 `200` 빈 목록, 빈 값·두 번·21자 `400 invalid_nickname` |

## 테스트하지 않는 것

- 한마디 읽기·쓰기(#495 머지 뒤 후속, PM 범위 5), 들어가는 길 ②(넘겨보기 카드)·③, 아지트 공개 끄기(단계 B), 확인 창에 빠지는 지우기 줄 붙이기(#480·#488 후속).
- O의 사람 아이콘과 첫 책장 그림: 공개 이름(접근 가능한 이름)이 정해지지 않아 보지 않는다(모호한 점 2).
- 아래 탭의 지금 탭 표시(모호한 점 3), 주소로 바로 연 방·시즌 안 화면의 ←가 어디로 가는지, 시즌 안 화면의 불러오기 실패·`404`(모호한 점 4), 로그인 뒤 그 주소로 돌아오는지(flows ⏳).

## 모호한 점

1. 순수 함수 이름과 자리: PM은 "이름은 frontend-dev가 정해도 되게"라 했지만 테스트는 import할 이름이 있어야 한다. `#lib/features/azit/index.ts`의 `keepsakeLostByDeleting`으로 정했다. 바꾸려면 PM이 이 파일의 `MODULE`·이름을 같은 작업에서 고친다(acceptance-change).
2. O의 사람 아이콘·첫 책장·받은 기념품의 접근 가능한 이름이 명세에 없다. 기념품만 "기념품 이름"(flows 11)으로 본다. 기념품을 장식(`aria-hidden`)으로 두면 `room_shows_the_owners_received_keepsakes_from_the_server`가 실패한다.
3. 아래 탭 "그대로(아지트 탭 켜짐 아님)": 들어온 탭(시즌)을 지금 탭으로 두는지, 아무 탭도 켜지 않는지 모른다. 보지 않는다.
4. 시즌 안 화면의 불러오기 실패와 `404`(그사이 함께한 시즌이 아니게 됨, 코드 틀림)의 화면이 명세에 없다.
5. 시즌 안 화면 머리에 시즌 이름·공개일을 두는지 명세에 없다(머리는 "O의 얼굴·닉네임 + 뒤로"만). 보지 않는다.
6. 공개일 질문의 `position`이 공개 전 질문 사이에 있을 때(seasons #295 불변식 2는 공개 뒤 질문 자리를 정하지 않는다) "구역·순서"를 요약 순서 그대로로 볼지, 공개 전 질문 다음(읽기 시트·다이어리 규칙)으로 볼지. 테스트는 공개일 질문이 맨 끝인 시즌만 쓴다.
7. 모의 API: 12-17 작성 때 모의의 `POST /invites/{code}/answers`가 `POST /seasons`로 만든 링크 시즌의 질문 id에 `400 invalid_question`을 주었다(같은 id가 `GET /invites/{code}`에 나온다). 그래서 모의 테스트에서 답을 만드는 단계를 빼고, 거르기의 남는 답은 화면 e2e 가짜 API로만 본다. frontend-dev가 확인할 것.
8. 방문 불가 문구 후보 "찾을 수 없는"은 닉네임이 없다는 뜻이 되어 받지 않는다(이유를 말하지 않는다). content-writer 확인.

## #544 2차: 시즌 안 화면의 마당 길과 마당 ←(test-designer 12-17)

대표 결정(12-17, 원문): Q11-544a "둔다. 함께 한 시즌만 보이니까 마당도 갈 수 있는거지?", Q11-544c "다이어리에서 연 마당이면 뒤로가기처럼 다이어리로 가야하는게 아닌가...??"(남의 아지트도 같은 규칙).
명세: flows 11 "남의 아지트에서 마당으로 가는 길 (12-17 #544)", "머리와 띠: 안 3(12-18 #567)" 표 "마당 보기:" 줄들, "마당 ← (12-17 #544)", `docs/content/diary-to-madang-copy.md` 6절(← 이름). ~~`design/current/azit-room-1216.md` "8차 (12/17, #544)"~~ 12-18 #567 안 3이 덮음.

### 12-18 #567 안 3에 맞춤(test-designer 12-18)

12-18 대표 #567 "안 3으로 진행. 마당보기 링크 남김."으로 "마당 보기"는 ← 줄 오른쪽 끝에 있고(맨 위·내린 뒤 같은 자리), 접근 이름은 보이는 글자 "마당 보기"다. Q11-567a는 PM 12-18이 Q11-544c B로 닫았다: 아지트에서 연 마당의 ←는 "{닉네임}의 아지트 시즌으로"이고 그 시즌 안 화면으로 간다(이 파일의 ← 테스트 그대로).

- 찾는 방법: `yardLink(page)` = `link` 이름 정확히 "마당 보기". `goToYard(page)`도 시즌 이름을 받지 않는다. ← 동작 테스트(연 곳으로, 120px 스크롤 자리, 다시 부르기, 관리 왕복 등)의 단언은 그대로다.
- 이름 바꿈: `season_page_has_a_link_named_season_name_madang_bogi_to_its_invite_code` → `season_page_has_a_link_named_madang_bogi_to_its_invite_code`, `another_season_page_of_the_same_owner_links_to_that_season_code_and_name` → `another_season_page_of_the_same_owner_links_to_that_season_code`(이제 이름으로 두 시즌을 가를 수 없어 href 코드로 가른다), `for_any_joint_season_name_and_code_the_season_page_links_to_that_code_named_after_that_season` → `for_any_joint_season_name_and_code_the_season_page_links_to_that_code_named_madang_bogi_only`, `on_the_empty_season_page_the_yard_link_sits_below_the_head_above_the_empty_line` → `on_the_empty_season_page_the_yard_link_sits_in_the_back_bar_row_at_the_right`(단언을 안 3 자리로 바꿈).
- 지움: `yard_link_sits_on_its_own_row_below_the_head_above_the_first_answer_at_the_right_end`. 이유: 8차 자리(머리 아래 새 줄)는 안 3이 덮었다. 안 3 자리(← 줄 안, 오른쪽 절반, 48 이상, 내려도 같은 자리·보임)는 `../azit-layout/season-band.e2e.ts` `yard_link_sits_at_the_right_of_the_back_bar_with_a_48px_target`, `back_button_and_yard_link_keep_their_place_after_scrolling`, `yard_link_stays_visible_in_the_scrolled_state`가 본다. 같은 것을 두 번 쓰지 않는다. 빈 상태의 자리는 season-band가 보지 않아(빈 상태는 보이는지만) 여기 남겼다.
- 겹침을 알고 남긴 것: `season_page_has_a_link_named_madang_bogi_to_its_invite_code`와 `tab_order_is_back_then_yard_link_then_the_first_answer`는 season-band의 `yard_link_is_a_link_named_as_it_reads_to_the_season_yard`, `focus_goes_back_then_yard_link_then_the_first_answer_card`와 겹친다. 앞의 것은 다른 시즌·빈 상태·닫힌 시즌·성질 테스트가 쓰는 `expectYardLinkOf`의 기본 경우(마당 길 하나, 새 창 아님)라서, 뒤의 것은 WebKit에서도 도는 문서 순서 검사라서 남겼다.

| 파일 | 덮는 명세 |
|---|---|
| `yard-link.e2e.ts`(새 파일) | 시즌 안 화면(답 있음, 빈 상태, 닫힌 시즌, 다른 함께한 시즌)에 링크 하나: 이름 정확히 "마당 보기"(시즌 이름이 붙은 이름의 링크 없음, 12-18 #567), 글자 "마당 보기", href `/i/{그 시즌 코드}`, 새 창 아님. 빈 상태의 자리: ←와 같은 줄, ← 오른쪽, 오른쪽 절반, 화면 안, 48 이상(답이 있을 때의 자리는 `../azit-layout/season-band.e2e.ts`). 문서 순서 ← → 길 → 첫 답. 올려 두기·초점으로 주소가 바뀌지 않음. 불러오는 중·`503`·끊김·`404`(방문 불가)·방 화면에는 없음. 누르면 그 시즌 마당, ← 이름 "{닉네임}의 아지트 시즌으로"(띄어쓰기 든 닉네임 그대로), 누르면 그 시즌 안 화면 주소와 보던 스크롤 자리, 돌아오면 `author_nickname` 답 목록을 다시 부름, 시트를 열고 닫은 뒤에도 ← 한 번, 브라우저 뒤로도 같은 곳. 새로 고친 마당과 주소로 연 마당은 "시즌 목록으로". fast-check 4회: 어떤 시즌 이름·코드(빈 상태 포함)든 그 코드의 링크, 이름은 "마당 보기"뿐 |

QA 3차 반려(12-17)로 더함: 마당 안에서 읽기 시트 → "{질문}, 내 답 보기"(앱의 닫기, 브라우저 뒤로), [고치기] 열고 닫기, 답 카드 → 넘겨보기 → "뒤로"를 거친 뒤에도 ← 이름 "{닉네임}의 아지트 시즌으로"·그 시즌 안 화면. ← 두 번 눌러도 한 번만 돌아간다.

QA 4차 반려(12-17)로 더함: 내가 크리스마스 시즌 주인일 때 "관리" 왕복(관리 ←, 브라우저 뒤로)·관리에서 답 받기 멈추기·초대 시트 뒤, 연출이 먼저 뜬 뒤(시드 `revealSeen: false`), 마당 → 읽기 시트 [함께한 사람] 하늘의 아지트 → 하늘의 시즌 안 → 다시 마당(← = "하늘의 아지트 시즌으로", 가장 가까운 연 곳), 마당에 있는 동안 서버에서 없어진 가람의 답이 돌아온 화면에 없음. `fake-api.ts`: 시드 `owner`가 보는 계정이면 요약 `viewer.is_owner` true, `GET /seasons`·`GET /seasons/{id}`·`POST /seasons/{id}/close`. 시즌마다 `id`. 시드 `revealSeen`(기본 true)과 `POST /invites/{code}/reveal-seen`. 기본 세계 응답은 전과 같다(주인 솔방울, 연출 봄).

`fake-api.ts`: 시드 `closed`(기본 `false`)를 더해 `InviteSeason.closed`로 준다. 다른 테스트는 기본값이라 바뀌지 않는다.
CI 목록(`ci.yml` web-e2e, `tests/rules/ci-steps.test.ts`)에 `yard-link`를 더해야 한다(PM 몫).

## #544 2차 모호한 점

1. ~~시즌 안 화면에는 시즌 이름 글이 없다(8차 "자리"). 링크 이름의 시즌 이름은 flows 11대로 요약의 `season.title`로 본다.~~ 12-18 #567 안 3: 링크 이름은 "마당 보기"뿐이라 풀렸다.
2. 시즌 안 화면의 불러오기 실패·방문 불가 화면 모양이 명세에 없다(위 모호한 점 4). 그래서 `GET /azits/{nickname}`·요약·답 목록을 모두 `503`·끊김·`404`로 덮고 1.5초 뒤 길이 없는지만 본다. 지금 구현에는 길이 없어 이 넷은 지금도 통과한다.
3. "누르기 전 마당 요청 없음"은 이 화면이 요약·답 목록을 이미 불러 요청 수로 가를 수 없다. 주소가 그대로이고 트리가 없는지로 본다.
4. ~~빈 상태의 "본문 칸 90%"는 답 카드가 없어 `main`(없으면 `body`) 폭으로 잰다.~~ 12-18 #567: 빈 상태 자리는 ← 줄 기준이라 쓰지 않는다. "← 줄 오른쪽 끝"은 season-band와 같게 "오른쪽 절반"으로 본다(끝에서 몇 px인지 명세에 값이 없다).
5. 스크롤 자리와 다시 부르기는 다이어리 `yard-back.e2e.ts`와 같은 방법(120px 안, 요청 수 늘어남)으로 본다.
6. 다이어리 시즌 안 화면의 "마당 보기" 접근 이름은 "{시즌 이름} 마당 보기"이고 남의 아지트는 "마당 보기"다(flows 11 "남의 아지트에서 마당으로 가는 길" 셋째 문단, PM이 하나로 맞출지 정함). 이 파일은 남의 아지트 쪽만 본다. 맞추면 이 파일이나 다이어리 `yard-link` 테스트 하나가 바뀐다.

## #691 acceptance-change (test-designer 12-22)

12-22 대표 "답화면 A1"(#691): 머리 [고치기]가 없고 글 칸을 눌러 고친다. 고칠 때 머리 알약은 바뀐 글이 생긴 뒤 "저장"(보이는 답도, Q3-691a B)이고, 바뀐 글 없이 닫기 ×·Esc·뒤로를 누르면 글쓰기가 닫힌다(Q3-691d A). 다이어리 ⋯ "고치기"로 연 글쓰기는 처음부터 "저장"이다(Q3-691c A). 이 폴더에서 바꾼 테스트와 앞 이름은 `../my-answer/README.md` "#691" 절 "acceptance-change" 표에 있다. 명세: `docs/design/flows/03-answer.md` "글 칸을 눌러 고치기".
