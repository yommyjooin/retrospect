> 독자: frontend-dev(구현), qa-reviewer, PM. 작성: test-designer(이슈 #679), 2026-12-22. 상태: 구현 전(지금 실패한다).

# 인수 테스트: 공개 후 마당 얼굴·공개일 연출의 사람 = `summary.participants` (#679)

이 폴더의 파일은 구현이 고치지 않는다. 테스트가 틀렸다고 생각하면 고치지 말고 보고한다(`docs/engineering/testing.md`).

## 무엇을 막나

운영(0.7.0)에서 공개된 시즌 마당에 사람(얼굴)이 하나도 없었다. 공개일 연출에서도 사람이 걸어오지 않았다. 웹이 서버가 보내지 않는 `summary.ornament_roster`를 읽었다. 모의 API(MSW)와 인수 테스트 가짜 API가 그 키를 줘서 시험이 통과했다.

## 명세

- 계약 `docs/architecture/contracts/answers.md` "`GET /invites/{code}/summary`"(313–320, #420): `SeasonSummary`의 키는 정확히 `questions`·`participants`다.
- 서버 응답 타입 `web/src/lib/api/openapi.json`의 `SummaryResult` → `SeasonSummary`·`SummaryParticipant`·`SummaryViewer`(모두 `additionalProperties: false`).
- `docs/design/reveal-spec.md` 1절(walk 단계), 2절(4단계 안내), 4절(끝 장면 "나" 표), 6절(인원 모양), 7절(0명·혼자).
- `docs/design/flows/07-after-reveal.md` 마당 구성(내 장식 아래 "나").
- **PM 기본(대표 답 대기, 이슈 #679 "열린 것")**: 공개 후 마당 얼굴과 연출에서 걸어오는 사람 = `summary.participants`. 공개 후에 처음 답한 사람과 답 없는 시즌 주인도 든다. 명세(reveal-spec·flows 06·07 "공개 전 참여자만")와 다르다. 대표가 다르게 답하면 이 폴더와 아래 "바꾼 기존 시험"을 다시 고친다.

## 실행

| 명령(`web/`) | 하는 일 |
|---|---|
| `PW_PORT=4198 npx playwright test tests/acceptance/reveal-participants --project=chromium-390` | 이 폴더의 e2e |
| `npx vitest run tests/acceptance/reveal-participants` | 가짜 API·모의 API 요약이 서버 모양인지(`server-shape.test.ts`) |

## 테스트 방식

- 가짜 API는 흐름 03 ①의 `../flow-03/fake-api.ts`다. 이 이슈에서 그 가짜의 요약을 서버 모양으로 바꿨다(`ornament_roster`·`has_new_answers` 뺌).
- `helpers.ts`의 `installServerShaped`는 요약 응답마다 openapi `SummaryResult`에 없는 키를 기록한다. 모든 e2e는 끝에(`afterEach`) 그 기록이 비었는지 본다. 가짜가 다시 서버에 없는 키를 주면 이 폴더 시험이 모두 실패한다.
- `server-shape.ts`는 openapi를 읽어 응답에서 스키마에 없는 키의 경로(예: `$.summary.ornament_roster`)를 찾는다. 값의 형식은 보지 않는다.
- 연출 장면의 사람은 `aria-hidden`이다(reveal-spec 8절). 걸어오는 사람 수는 직접 세지 못한다. 그래서 공개 이름으로 보이는 것으로 본다.
  - 내가 걸어오는 사람 안에 있으면 4단계 안내("트리에 불을 켜 볼까요?")와 "내 불빛을 트리에 걸기"가 나온다.
  - 걸어오는 사람이 있으면 끝 장면은 2.2초 안에 오지 않는다(걸어올 사람이 0명이면 약 2초, reveal-spec 7절).
  - 끝 장면의 "나" 표가 하나다. 끝 장면 뒤 마당의 얼굴 수가 participants 수다.
- 시계는 ③(`../flow-03-reveal/README.md` "시계")과 같다.
- 대표 신고 꼴: 함께한 사람 2명(시즌 주인 = 나, 하늘). 둘 다 공개 전에 답을 남겼다(`OWNER_VIEW`). 같은 시즌을 참여자 쪽에서도 본다(`PARTICIPANT_VIEW`).

## 구현이 맞춰야 할 공개 이름

새 이름은 없다. 흐름 03 ①(`../flow-03/README.md`)과 ③④(`../flow-03-reveal/README.md`)의 표를 그대로 쓴다: 장식 버튼 이름 = 닉네임, 내 것 `{닉네임}(나)`, 화면 글 "나"(내 장식 표), "공개 완료"/"공개 예정" 칩, 트리 "트리: 모두의 답 읽기", 이름표 "{닉네임}님 답 넘겨 읽기", "건너뛰기", 4단계 안내, "내 불빛을 트리에 걸기", 끝 장면 글, "나중에 트리에서 골라 읽을게요", 다시 보기 "공개일 연출 다시 보기", 팻말 "함께한 {N}명".

구현이 고칠 곳(이슈 #679 조사): `summary.participants`로 얼굴·연출 명단을 만든다. 모의 API(`web/src/mocks/seasons.ts`)의 요약에서 `ornament_roster`를 뺀다. `server-shape.test.ts`의 MSW 시험이 그것을 본다.

## 파일과 명세

| 파일 | 덮는 명세 |
|---|---|
| `server-shape.test.ts` | (Vitest) 요약 경로의 200 스키마가 `SummaryResult`, `SeasonSummary` 키 = `participants`·`questions`, 검사기가 `ornament_roster`·항목 안 키·viewer 키를 잡음, `null` 요약과 서버 모양을 받아들임, 흐름 03 가짜 요약(공개 1ms 전·정확히 공개·공개 후·답 없는 주인·함께하지 않은 사람)이 서버 모양, MSW 모의 요약(시즌 열 개, 로그인 뒤)에 `ornament_roster`와 모르는 키 없음, 공개 후 모의 시즌에 participants·`is_me` 하나 |
| `yard-faces.e2e.ts` | 대표 꼴 2명(주인 쪽·참여자 쪽)에서 얼굴 둘·"(나)"·"나" 표, 6명(공개 후 처음 답한 사람·답 없는 주인 포함, 나만 보는 답만 있는 사람 빼고) 얼굴 정확히 6, 21명 mid "나" 표·이름 버튼 없음, 32명 stand 눈길 여덟(나 포함)·팻말 32 |
| `reveal-walk.e2e.ts` | 대표 꼴 첫 연출: 0명 짧은 연출이 아님(2.2초 안에 끝 장면 없음), 4단계 안내·내 불빛 버튼(주인 쪽·참여자 쪽), 끝 장면 "나" 표, 끝 장면 뒤 마당 얼굴 둘. 다시 보기: 같은 걸어옴·안내, "나" 표, 마당 얼굴 둘. 21명: 0명 연출 아님, 끝 장면 "나" 표 |
| `before-reveal.e2e.ts` | 반례: 공개 전(공개일 5일 뒤)에는 요약에 participants가 있어도 연출 없음, "공개 완료"·읽는 트리·이름표·읽기 시트 없음, 남의 본문 없음. 공개 전 마당은 흐름 02 모습 그대로 |

## 바꾼 기존 시험(같은 PR)

가짜를 서버 모양으로 바꾸고 PM 기본(얼굴 = participants)을 따르려고 고쳤다. 대표가 "공개 전 참여자만"으로 답하면 되돌릴 목록이다.

- `../flow-03/fake-api.ts`: 요약에서 `ornament_roster`·`has_new_answers`와 `roster`·`hasNewAnswers` 옵션을 뺐다. `FACE_OTHERS`(얼굴이 있는 남 = participants에서 나 뺀 것)를 더했다. `PRE_CHANGE_ROSTER`(P10 배포 전 고정 명단)를 뺐다: 서버 요약으로는 그 명단을 받을 수 없다.
- `../flow-03/fake-api.test.ts`: 요약 키 = `questions`·`participants`(공개 전후), 항목 키, participants 범위(다온·솔방울 포함, 몽글 없음), 공개 후 답하면 participants에 듦.
- `../flow-03/yard.e2e.ts`: `every_participant_has_exactly_one_ornament_and_mine_reads_na`, `post_reveal_participant_and_answerless_owner_each_get_an_ornament`(앞 판 "get_no_ornament"), `ornament_of_the_answerless_owner_leads_to_no_answers_yet`(앞 판 몽글 P10), `answerless_owner_reads_and_has_an_ornament_of_their_own`, `post_reveal_participant_sees_real_ornaments_including_their_own`, 15명 경계는 주인 없는 시즌. `a_person_in_a_roster_fixed_before_the_change_keeps_the_ornament`는 지웠다.
- `../flow-03/outsider.e2e.ts`: `after_leaving_and_reentering_ornaments_show_real_names_including_mine`(앞 판 "but_none_for_me").
- `../flow-03/principles.e2e.ts`: 나만 보는 답 본문 검사의 마당 길을 몽글(P10) 대신 답 없는 주인 장식으로.
- `../flow-03-flip/person-flip.e2e.ts`: 마당의 빈 장 길을 답 없는 주인으로. `../flow-03-flip/flip-write-and-failure.e2e.ts`, `../closed-season/my-empty-page.e2e.ts`: 명단 덮기를 뺐다(답 없는 주인은 이제 장식이 있다).
- `../flow-03-reveal/crowd.e2e.ts`: 경계(15/16, 30/31) 시험은 주인 없는 시즌. `an_answerless_owner_of_thirty_one_others_stands_on_the_path_as_me_with_seven_others`(앞 판 "sees_eight_others_and_none_of_their_own").
- `../flow-03-reveal/seats.e2e.ts`: `the_end_scene_marks_the_answerless_owner_with_na`(앞 판 "has_no_na_mark…").
- `../flow-03-reveal/reveal-run.e2e.ts`: `an_answerless_owner_gets_the_reveal_with_the_ask_and_my_light_stage`(앞 판 "without"), `an_owner_alone_in_the_season_still_walks_in_so_the_reveal_is_not_the_short_empty_one`(앞 판 "with_nobody_answering…short_reveal"). 0명 연출은 participants가 빈 때뿐이라 볼 수 있는 계정에게는 생기지 않는다.
- `../hanmadi/solo.e2e.ts`, `../madang-delete/fixtures.ts`: 요약에 `ornament_roster`·`has_new_answers`를 끼우던 줄을 뺐다(흐름 04 가짜의 participants 그대로).

- (#679 QA 1차) 로그인 전에 쓰고 "남기기"에서 로그인한(번호·카카오) 공개 전 참여자는 남긴 직후 연출에 내가 걸어와 4단계 안내·"내 불빛을 트리에 걸기"가 있다(`../history-entries/participant-leave-back.e2e.ts` `participant_{way}_walks_in_and_gets_the_ask_and_my_light_in_the_reveal_after_leaving`). 반례: 처음 남긴 사람은 같은 길에서 4·5단계 없음(`../history-entries/reveal-back.e2e.ts` `newcomer_{way}_first_answer_reveal_has_no_ask_or_my_light`).

## 모호한 점

1. **`has_new_answers`(#168 새 답 반짝임)도 서버가 보내지 않는다.** openapi `SeasonSummary`에 없고 계약도 "키는 정확히 이것뿐"이다. 운영에서 새 답 반짝임은 늘 꺼져 있다. 이 이슈 밖이라 MSW 시험은 이 키 하나만 봐준다(`KNOWN_MOCK_ONLY`). 흐름 02 가짜(`../flow-02/fake-api.ts`)와 그 시험은 그대로다. 따로 이슈로 정할 일: 계약에 넣을지, 웹·모의·흐름 02 시험에서 뺄지.
2. **답 없는 주인·공개 후 처음 답한 사람의 4·5단계(안내·내 불빛).** reveal-spec 1절은 "내 사람이 없으면(공개 전 답 없는 함께한 사람, 함께하지 않던 사람) 4·5단계가 없다", 6-3은 "함께하지 않던 사람은 남긴 직후 … 4·5단계가 없다"다. PM 기본으로 이 사람들도 걸어오면 "내 사람"이 생긴다. 이 PR은 걸어오는 사람에 내가 있으면 4·5단계가 있다고 읽었다(답 없는 주인 시험을 "with the ask"로 바꿈). 처음 남긴 직후 연출(`../flow-03-reveal/reveal-once.e2e.ts` `leaving_the_first_answer_opens_the_reveal_at_once_without_the_ask_or_my_light`)은 명세 문장이 따로 있어 바꾸지 않았다. 대표·planner 확인이 필요하다.
3. **16–30명 연출에서 내가 눈길 열 명 안에 서는지**: reveal-spec 6-3은 "눈길 열 명(`SLOTS` 그대로)"만 말한다. 21명 시험은 안내 단계를 보지 않고 "0명 연출이 아님"과 끝 장면 "나" 표만 본다.
4. **걸어오는 사람 수 자체**: 장면이 `aria-hidden`이라 세지 못한다(③ README 모호한 점 0과 같다). 보려면 명세가 공개 이름(예: 장면 aria-label에 인원)을 정해야 한다.
5. **P10(12-15 배포 전에 고정된 명단)**: 서버 요약에는 그 명단이 없다. PM 기본이면 P10 사람(나만 보는 답만 있는 사람)의 장식은 사라진다. flows 07 583줄과 다르다.
6. **"나" 표의 셀렉터**: 화면 글 "나"(정확히)를 센다(③ `seats.e2e.ts`와 같다). 다른 곳에 글자 "나" 하나만 있는 요소를 두면 이 시험이 틀리게 센다.
