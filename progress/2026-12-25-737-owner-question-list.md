# 2026-12-25 — #737 안 A 시즌 주인 질문 목록 (맨 위가 지금 상태, 아래는 기록)

## 지금 상태 (구현 끝, QA 통과)

브랜치 `feat/737-owner-question-list`, 작업 폴더 `../retro-737a`. 서버 변경 없음.

### 한 일(커밋)
- `dd12015e`·`0265c3fb`: `QuestionRows`를 `QuestionList`에서 뽑고 주인 줄 능력·옮기기·빼기·보관하기·길게 눌러 끌기를 더함.
- `2f02a185`: 만들기 2단계 이사. `d7125ac1`: 관리 이사 + 죽은 코드 지움(`ReorderList`, 편집 모드 문구, 질문 고치기·더하기 시트, `QuestionEditSheet`의 구역·잠금 길) + docs(`frontend.md`, `web-client.md`).
- `e223fc93`: 주인 화면 글 "질문 추가하기". `b4d4160f`·`37ae679e`: 시험 맞춤(밀린 단추 숨김, 같은 글 막기, 포커스, 스크롤, 단추 차례).
- `911b47a6`: QA 1차 반려 6건. `3358797a`: 2차(미리 단 touchmove, 보관 전 확인, 지우기 중 닫기 막음). `4da8d922`: 거절 글 분리, 둘째 손가락. `a4e39185`: × 뒤 그만두기 확인. `ca3f8ad9`: 마지막 질문 안내가 먼저.

### 결정과 이유
- 버리기 확인 규칙 하나: 버리지 않은 글(고친 열린 줄·쓴 더하기 칸)이 있으면 ×·←·다음·브라우저 뒤로·탭 이동·"보관하기"·"빼기"가 모두 같은 "버리기/계속 고치기"를 먼저 묻는다(`isDirty()` 한 값, `beforeNavigate`). "지우기"는 지우기 확인 시트 하나만. "버리기" 뒤 ×는 적은 내용(`written`)이 있을 때만 그만두기 확인이 이어진다.
- 마지막 질문 안내가 버리기 확인보다 먼저다(`runAction`에서 `lastGuarded`를 먼저). 잃는 글이 없게.
- 열린 줄 단추 차례: 저장 → 접기 → 위로 → 아래로 → 보관하기 → 지우기(만들기 빼기). DOM 차례 = 보이는 차례, 2열 격자. 시트를 여는 단추는 가운데 선 오른쪽(#732).
- 거절 글을 한 일에 맞춤: [저장]·옮기기 × 공개 "공개된 뒤라 고칠 수 없어요." / 멈춤 "답 받기를 멈춘 시즌이라 고칠 수 없어요."; [추가하기] "지금은 질문을 추가할 수 없어요."; `question_locked` "답이 달린 질문이라 글은 고칠 수 없어요."(참여자 글과 다름); 그 밖 "지금은 바꿀 수 없어요. 화면을 다시 열어 주세요." [저장] 글은 열린 줄의 까닭 한 줄 자리에 한 번만.
- 같은 글 키 = 서버 `rules.question_text_key`와 똑같이(공백·범주 P·Z만 지움, 기호·대소문자·NFC 그대로, 빈 키끼리도 같음). `create.ts` `questionKey`.
- 옮기기는 낙관적: 보이는 차례를 먼저 바꾸고 실패하면 되돌리며 토스트 하나(`applyMove`). 옮기기 단추는 저장된 자리 기준·`aria-disabled`라 요청 중에도 포커스가 남는다.
- 끌기 touchmove: 아이폰 Safari가 터치 시작 뒤에 단 `touchmove`의 `preventDefault`를 안 들을 수 있어 목록 루트에 `passive: false`로 마운트 때 미리 단다(Svelte action). 들린 동안만 막는다. 같은 까닭이 dnd-kit 소스 `TouchSensor.ts`의 `setup()` 주석에 있다(QA가 찾음).
- 끌기 중에는 다른 손가락의 들기·밀기·열기를 막는다. 자동 스크롤은 넣지 않았다(명세에 없음, "위로·아래로 옮기기"가 대신).

### QA 반려와 고침
- 1차: 쓴 글을 말없이 잃음(×·뒤로), 끌어 놓은 줄이 응답 전에 되돌아감, `question_locked` 뒤 글 칸 복귀, 거절 글, 요청 중 [저장], 같은 글 비교 → `911b47a6`.
- 2차: 아이폰 touchmove, 둘째 손가락, 고친 글 보관 전 확인, 지우기 요청 중 닫기, 머리 주석 → `3358797a`·`4da8d922`·`a4e39185`·`ca3f8ad9`.
- 최종: 통과(ff3967f4 + `question-list.ts` 시험 도우미). check·eslint·vitest 1431, e2e 350과 152(chromium-390), 뮤턴트 모두 잡힘.
- CI 1차(run 51782376923) 실패와 고침:
  - 눌림 2px 없음(`button-rules/shadow`): 줄·"질문 추가하기"·구역 고르기·[저장]·[추가하기]가 전역 `.btn`을 쓰지 않았다 → `a88b72d7`·`c4e8e7b1`, 시험 화면 10개 `6bff3dc7`.
  - 밀기 시험(`edit-manage`) 둘은 줄이 붙박이 머리 띠 뒤에 있는데 좌표로 눌렀다 → `4ca451b1`. 셋은 밀기 65ms 뒤에 눌러 브라우저가 click을 만들지 않았다(Linux에서 18/18 재현, 150ms 뒤부터는 늘 됨) → 줄이 멈춘 뒤 누름 `53eceeff`. 제품은 고치지 않았다.
  - 샤드가 20분 제한에 걸림 → 5 → 7, WebKit 2 → 3 `26560483`.

### 남은 일
- 아이폰 실기기에서 길게 눌러 끌기를 한 번 확인한다. 실행: `web/`에서 `npm run dev -- --host --port 5173` 뒤 아이폰으로 `http://<맥 와이파이 주소>:5173/`. 모의 API가 http 로컬 IP에서 도는지는 못 봤다.
- #775: 관리 화면에서 새로고침하면 쓴 글을 잃는다. 401이 오면 이동이 막히고 버리기 시트가 뜬다(글은 남지만 까닭이 시트 뒤에 있다). QA 권고 3·4·5도 여기에 있다.
- #732에 남는 두 번 누름: 고친 열린 줄이 있을 때 다른 줄·더하기 줄·←를 두 번 누르면 둘째 누름이 "버리기"에 떨어질 수 있다. "시즌 지우기로"를 두 번 누르면 이어 열리는 시즌 지우기 시트의 단추에 떨어질 수 있다(명세 "남는 곳").
- WebKit·320·1280 e2e는 CI에서 본다.
- 인수 시험 README의 "편집 모드" 서술(test-designer).

### 다음 시작점
`web/src/lib/features/season/QuestionRows.svelte`(줄·끌기·확인 시트), `CreateSeason.svelte`(만들기 어댑터, `quit`·`guardStep`), `ManageSeason.svelte`(`call`·`failOf`·`questionRows`). 시험: `web/tests/acceptance/create-polish/`, `flow-04/question-drag.e2e.ts`, `contribute-737/`.

---

# (기록) 설계 메모 — 코딩 전에 쓴 글. 구현 전 결정이라 위 "지금 상태"와 다를 수 있다

> frontend-dev. 명세 `docs/design/flows/10-season-manage.md` "질문 목록 (12-24 #737 안 A)", `05-questions.md`. 이 메모는 코드를 짜기 전 결정과 물음이다. 시안·문구는 읽기만 했다.

## 1. 이미 배포된 부품 (그대로 쓴다)

| 부품 | 지금 하는 일 | 주인 화면에서 |
|---|---|---|
| `QuestionList.svelte`(667줄) | 구역별 줄, 줄 열기·접기, 쓴 칸·더하기 줄, 고친 내용 확인 시트, 한 번에 한 요청(`ListDraft.sending` 표), 거절 한 줄, 포커스 규칙, 스크린리더 알림 | 뼈대로 쓴다. 새로 만들지 않고 넓힌다 |
| `SwipeRow.svelte` | 터치·펜만 왼쪽 밀기, 단추 하나, 절반 넘게 밀면 실행, 마우스 없음, 타이머 없음(포인터 이벤트) | 그대로 |
| `question-list.ts` | `ListRow {id,text,zone,note,kind}`, `ListDraft`, `createListDraft`, `nextTicket` | `kind`와 동작을 늘린다 |
| `ZonePicker`, `BackHead`, `ScreenHead`, `Sheet`, `ActionToast`, `contribute-messages.ts` | 구역 고르기, 머리, 시트, 되돌리기 토스트, 문구 | 그대로. 문구는 새로 필요한 것만 더한다(아래 8) |

## 2. 새로 만드는 것

1. **줄 종류와 동작 넓히기**: `ListRow.kind`를 참여자 셋(`plain`·`mine`·`locked`)에 주인 쪽을 더한다. 만들기 줄 / 관리 줄(주인 질문, 답 없음) / 관리 줄(글 잠김: 답 있음·보탠 질문) / 공개 후·닫힘 줄(글·구역 잠김, 보관·지우기만). 동작은 부르는 쪽이 `QuestionList`에 주는 콜백 묶음이다: `onsave(id, patch)`, `onadd(zone, text)`, `onremove`(만들기) / `onarchive`·`ondelete`(관리), `onmove(id, toIndex)`. 줄이 가진 동작이 없으면 그 단추가 없다.
2. **결과 모양 통일**: 지금 `ContributeResult`는 참여자 거절 코드에 묶여 있다. 주인 쪽은 `ok`/`refused(code)`/`failed`/`unauthorized` 넷이므로 `ListResult`로 넓히고 거절 문장 고르기(`questionRefusal`)는 부르는 쪽에 둔다.
3. **옮기기**: 열린 줄 안 "위로 옮기기"·"아래로 옮기기" 단추(첫·끝 줄에서 없어짐). 옮겨도 줄은 열린 채, 포커스는 누른 단추, 스크린리더에 "{n}번째로 옮겼어요".
4. **길게 눌러 끌기**: 새 포인터 이벤트 부품 `LongPressDrag`(구역 안에서만, 라이브러리 없음). 지금 `ReorderList`의 끌기를 뜯어 쓰되 ≡·−·"들기" 모드는 버린다. 들려면 오래 눌러야 하는데 그 시간만 제스처 문턱이다(아래 9의 2).
5. **보탠 사람 줄**: 서버 `SeasonDetail.questions[].added_by_nickname`는 이미 내려오고 `schema.d.ts`에도 있다. 웹이 `manage-wire.ts`·`owner.ts`(`OwnedQuestion`)에서 안 읽고 있어서 `addedByNickname`을 더하고 줄 `note`로 쓴다. 모의 API(`src/mocks/seasons.ts`)에도 보탠 질문 한 줄을 둔다.
6. **어댑터 둘**: 만들기(기기 안 초안)와 관리(서버)가 위 콜백을 각자 채운다. `QuestionList`는 서버·계정·초안 모양을 모른다(참여자 때와 같은 규칙).

## 3. 만들기 2단계와 관리의 다른 점

| | 만들기 2단계 (`CreateSeason`) | 관리 (`ManageSeason`) |
|---|---|---|
| 상태의 원본 | `questions`(`DraftQuestion[]`, 기기 안) | 서버 `OwnedSeason`(요청 응답으로 통째 바뀜) |
| 요청 | 없음. 동작이 즉시·동기. 실패·거절 없음 | 줄마다 `PATCH`/`DELETE`/`POST`. 거절 `409`가 여럿 |
| [저장] | 초안에 넣는다 | `PATCH`(글이 잠기면 `{zone}`만, 아니면 바뀐 키만). 응답 뒤 줄이 닫힌다 |
| 빼기 | 바로 빠짐 + 토스트 "되돌리기"(초안에 되넣기, 원래 구역 자리, 30개면 안내) | 답 없음 "지우기"(확인 시트 → `DELETE`). 답 있음 "보관"(`PATCH archived`) + 토스트 "되돌리기"(= 다시 보이기 요청) |
| 마지막 1개 | 빼서 0개가 된다("다음"에서 오류) | 마지막 보이는 공개 전 질문은 서버에 안 보내고 안내 시트 |
| 순서 | 초안 순서 바뀜 | `PATCH {zone_index}`. 응답 전 놓은 자리에 두고 거절이면 원래 자리 |
| 되는 줄 | 모든 줄 | 공개 전 열린 시즌만 글·구역·순서. 공개 후·닫힘·지난 시즌은 잠긴 글 + 보관·지우기 |
| 화면을 떠남 | 단계 이동·← 에서 고친 열린 줄 확인 시트 | ←·관리 닫기에서 같은 확인 시트 |

## 4. 상태

줄 상태: 닫힘 → (누름) 열림 → (글·구역을 고침) 고친 열림 → [저장](관리는 요청 중 → 응답) → 닫힘. 닫힘 → (왼쪽 밂, 터치만) 밀림 → 단추 누름 또는 절반 넘게 밀고 놓음 → 동작. 닫힘 → (오래 눌림) 들림 → 놓음 → 순서. 목록 전체: 열린 줄 하나, 밀린 줄 하나, 더하기 칸 하나, 요청 중 하나(`ListDraft.sending`의 표 번호, 원시값). 열린 줄이나 더하기 칸이 있으면 다른 줄을 열거나 밀거나 들 때 고친 것이 있으면 확인 시트("버리기"/"계속 고치기"), 없으면 그냥 옮긴다.

| 일 | 만들기 | 관리 |
|---|---|---|
| 저장 성공 | 줄 닫힘, 구역이 바뀌었으면 새 구역 끝 | 응답의 시즌으로 목록이 바뀜, 줄 닫힘 |
| 저장 실패(5xx·끊김) | 없음 | 줄 열린 채, 쓴 글 그대로, 칸 아래 한 줄 |
| 거절 `question_locked` | 없음 | 잠긴 모양 + 까닭 한 줄 |
| 거절 같은 글·30개·공개·닫힘 | 같은 글만(초안 검사) | 칸 아래 한 줄(5절 경계 그대로) |
| 되돌리기 성공 | 줄이 돌아오고 포커스가 그 닫힌 줄로 | 다시 보이기 요청 뒤 같음 |
| 되돌리기 실패 | 30개면 토스트 | 줄은 보관된 채 + 실패 한 줄, "보관한 질문"에서 다시 보이기 |
| 되돌리기를 기다리는 사이 다른 줄을 뺌 | 앞 토스트가 사라지고 앞 것은 못 되돌림 | 같음 |
| 요청 중 | 해당 없음 | 밀기·끌기·열린 줄 단추가 안 눌림(스크롤은 됨). 응답은 보낼 때 표 번호·시즌 코드와 지금이 같을 때만 받는다(원시값 비교, 다른 시즌·계정이면 버림) |

## 5. 밀기를 못 하는 사람의 길

- **마우스**: 밀기·끌기 없음(명세). 줄을 눌러 열고 "빼기"·"보관하기"·"지우기"·"위로/아래로 옮기기"를 누른다.
- **키보드**: 닫힌 줄은 단추("{글}, 열기"). Enter·Space로 열면 포커스가 글 칸(잠기면 구역 고르기)으로 간다. Tab 순서는 글 칸 → 구역 → 저장 → 접기 → 옮기기 → 보관·지우기(빼기). Esc는 접기와 같다. 닫히면 포커스는 그 닫힌 줄, 줄이 빠지면 같은 구역 다음 줄 → 앞 줄 → 그 구역 더하기 줄.
- **스크린리더**: 밀기를 따로 알리지 않는다(명세). 같은 일을 하는 단추가 열린 줄 안에 늘 있다. 옮기고 나면 `aria-live`로 "{n}번째로 옮겼어요", 줄이 빠지면 토스트(`role="status"`, 포커스를 안 가져감).
- **터치 보조 기술(스위치·음성)**: 열린 줄 단추로 같은 일이 된다. 밀린 줄의 단추는 드러났을 때만 눌린다(`inert`).

## 6. 없앨 코드

- `CreateSeason.svelte`: `editing`, `toggleEditing`의 "편집"·"완료" 단추, − 와 ≡를 위한 `focusRow(…, 'minus')` 분기, `removeQuestion`의 편집 모드 의존, `ReorderList` 사용, 질문용 `QuestionEditSheet`('add'·'edit'). 되돌리기 토스트·`removed`·`rowAfterRemoval` 같은 순수 함수는 남겨 어댑터가 쓴다. 3단계 공개일 질문은 `QuestionEditSheet`를 계속 쓴다(명세: 공개일 질문은 그대로).
- `ManageSeason.svelte`: `editing`, `pressMinus`, `archiveByMinus`(→ 어댑터의 밀기 "보관"으로 이사), 질문 고치기·더하기 시트(`{kind:'question'}`·`{kind:'add'}`)와 "질문 더하기" 단추(→ 구역 끝 더하기 줄). `last`·`deleteQuestion` 시트는 남는다.
- `ReorderList.svelte`: ≡ 손잡이, 들기 모드(`lifted`, `aria-pressed`), −(`removeName`·`onremove`), `editing`. 끌기 핵심(포인터 이벤트, 구역 안 한정)만 `LongPressDrag`로 옮기고 파일은 지운다.
- `owner-messages.ts`의 `createMessages.edit·editDone·removeName`, `editTitle` 등 편집 모드 문구와 `.qcard` 스타일. `docs/engineering/frontend.md`·`web-client.md`의 "편집 모드" 서술은 같은 커밋에서 고친다.

## 7. 서버 변경

필요 없다(명세 "서버: 바뀌는 것 없음"). 읽기 쪽 `added_by_nickname`은 이미 있다. 주인이 보탠 질문을 지우는 길(`DELETE /seasons/{id}/questions/{qid}`)과 보관(`PATCH archived`), 순서(`zone_index`)가 지금 되는지는 코딩 첫날 모의·시험으로 한 번 확인한다. 되지 않으면 멈추고 보고한다.

## 8. 명세에서 모호한 점 (정해 줄 곳)

1. **마우스 끌기**: "길게 눌러 끌기"가 마우스에도 되나. 밀기는 "마우스 끌기는 들기와 헷갈린다"며 마우스를 뺐는데 끌기 표에는 마우스를 따로 말하지 않았다. 지금 `ReorderList`는 ≡를 눌러 끄는 마우스가 된다. 추천: 마우스는 끌기도 없다(옮기기 단추만). 근거: 같은 헷갈림, 대안 단추가 늘 있다.
2. **"길게 누름" 시간**: 상태를 짐작하는 타이머는 아니지만 시간 문턱이다. 지금 코드는 400ms. 표준 값(기기 롱프레스)을 쓰라는 명세와 맞춰 일단 400ms를 한 상수로 둔다. 타이머로 상태를 추측하지는 않는다(포인터 이벤트와 이동 거리로 가른다). 이의가 있으면 알려 달라.
3. **열린 줄에서 옮기기를 누르면 고친 글은?** 글을 고친 채 옮기기를 누르면 글을 잃지 않게 "고친 열린 줄"은 그대로 두고 순서만 바꾼다(관리는 순서 요청만 보내고 글은 [저장] 때). 명세에 없다. 추천: 그대로 두고 순서만.
4. **마지막 질문의 밀기 단추**: 안내 시트를 여는 단추가 "지우기"/"보관"인지 모양을 따로 둘지. 명세는 "그 질문의 단추"다. 그대로 쓴다.
5. **글 잠김 줄 까닭 문구, 주인 쪽 안내 한 줄, 옮기기 알림 "{n}번째로 옮겼어요", "{닉네임}이 추가한 질문" 줄 문구, 보관 설명(`archiveLine`)**: 문구 문서가 없거나 초안이다(`737f-season-manage-copy.md` 29번만 있음). content-writer 확정 전에는 가안으로 쓰고 키 이름을 문구 문서와 맞춘다.
6. **안내 한 줄은 늘 보이나 처음 한 번인가**: 명세는 "늘"(planner 판단), 시안은 "처음 한 번". 기기 기록을 안 남기는 쪽으로 늘 보인다. 대표·designer가 바꾸면 바꾼다.
7. **관리 공개 후·닫힌 시즌 안내 한 줄**: "밀면 보관·지우기" 부분만 맞다. 문구가 정해져야 한다.
8. **터치 두 번 누름(#732)**: 이 목록에도 같은 구멍이 있다. 열린 줄의 "지우기"를 두 번 누르면 첫 누름이 확인 시트를 열고 둘째 누름이 같은 자리에 선 시트의 확인 "지우기"에 떨어질 수 있다(WebKit은 `detail`이 1,1이라 `detail ≥ 2` 거르기로는 못 막는다). 만들기의 "빼기"·밀기 단추도 줄이 빠진 자리에 다음 줄이 올라와 둘째 누름이 다음 줄을 연다. 타이머 없이 막는 길 제안: 파괴하는 단추(확인 시트의 "지우기", 밀기 단추)는 `pointerdown`이 그 단추에서 시작해 그 단추에서 끝난 `click`만 받는다(시트가 뜬 뒤 새로 시작한 누름만). #732의 planner 결정이 나기 전에는 이 제안을 코드로 넣지 않고, 확인 시트가 있는 일(관리 지우기)만 먼저 이 방법으로 막을지 물어본다.
9. **30개일 때 더하기 줄**: 모두 없어지고 맨 아래 한 번 문장. 되돌리기가 30개를 넘기는 경우도 같은 문장(명세). 확인만 한다.

## 9. 커밋 순서 (매번 check·lint·vitest 통과, 문서는 같은 커밋)

1. **읽기 쪽 준비**: `addedByNickname`(`manage-wire.ts`·`owner.ts`·모의 API), `ListResult`, `ListRow.kind` 넓히기. 화면 변화 없음. 단위 시험.
2. **`QuestionList` 일반화**: 콜백 묶음, 옮기기 단추, 보관·지우기·빼기 단추, 안내 줄. 참여자 화면과 그 인수 시험은 그대로 통과해야 한다. 이 단계의 단위 시험은 줄 상태와 거르는 규칙(순수 함수).
3. **`LongPressDrag`**(포인터 이벤트, 구역 안 한정, 단위 시험 가능한 거리·방향 가르기).
4. **만들기 2단계 이사**(`CreateSeason`의 단계 2 블록을 새 목록으로). 편집 모드·질문 시트 삭제. 이 커밋부터 옛 인수 시험(`flow-04` 질문 끌기, `create-polish` 편집 등)이 깨지므로 test-designer가 새 인수 시험(명세 시험 1–6, 만들기 판)을 먼저 올려 두어야 한다.
5. **관리 이사**(`ManageSeason`). 편집 모드·질문 시트 삭제, 밀기 "보관/지우기"와 되돌리기, 마지막 질문 시트.
6. **죽은 코드 제거**(`ReorderList`, 쓰지 않는 문구) + `frontend.md`·`web-client.md`·`web/tests/acceptance/*/README`의 서술(test-designer 소관은 보고만).

각 커밋에서 `git commit -- <경로>`로 내 파일만 담는다. e2e는 4·5번에서 chromium-390, `--workers=1`, 고유 포트로 `create-polish`·`flow-04`·새 시험만 돌린다.

## 10. 지금 막힌 것

없다. 8의 1·3·8은 코딩 전에 답을 받으면 덜 되돌린다(막지는 않는다).

## 진행 (12-25, 커밋 순서 1–3)

- 1/3 `1c7b2751`: `OwnedQuestion.addedByNickname`(서버가 이미 주던 `added_by_nickname`), 모의 API 보탠 질문 한 줄, 단위 시험.
- 2/3 `dd12015e`: `QuestionRows.svelte`를 `QuestionList`에서 뽑았다(줄·구역·더하기·확인 시트·요청 표). `QuestionList`는 머리·제목·안내만 남은 덮개다. 줄 능력은 `question-list.ts`의 `abilitiesOf`(kind `owner`와 `textEditable`·`zoneEditable`·`lockReason`·`action`·`movable`), 새 props `canAdd`·`onremove`·`onarchive`·`onmove`·`guardLast`·`onlast`. 결과 모양은 메모의 `ListResult`를 만들지 않고 기존 `ContributeResult`/`ContributeFail`(`last_question`·`locked`·`gone`·`failed` 등이 이미 있다)을 그대로 쓴다. 참여자 화면은 `contribute-737` 110건 그대로 통과.
- 3/3: 길게 눌러 끌기를 `QuestionRows` 안에 넣었다(`LongPressDrag`를 따로 뽑지 않고 줄 묶음의 포인터 핸들러로 두었다: 끌 줄·구역·열린 줄 상태를 이미 이 부품이 가진다). 터치·펜만, 같은 구역 안만, `LONG_PRESS_MS = 400`·`MOVE_SLOP = 8` 상수, 자리 계산 `dropIndex`(단위 시험), Esc·`pointercancel`이면 요청 없음, 끌고 난 뒤 click은 삼킨다. 들기 전에 움직이면 스크롤·밀기로 보고 끌기를 포기한다. 아직 어느 화면도 `movable` 줄을 주지 않아 끌기는 화면에서 안 보인다(4번 이후에 e2e로 확인한다). 가장자리 자동 스크롤은 없다.

## 진행(12-25, 커밋 순서 4: 만들기 2단계 이사)
- `CreateSeason` 2단계는 `QuestionRows`를 쓴다. 기기 안 초안(`questions`)을 고치는 어댑터: 더하기(`insertAtZoneEnd`)·저장(`replaceQuestion`)·옮기기(`moveToZoneIndex`)·빼기(`removeQuestion`, 토스트 되돌리기). 편집 모드·`ReorderList`·질문 고치기/더하기 시트는 이 화면에서 뺐다(파일 삭제는 6단계).
- 2단계에서 [다음]·← 앞에 고친 열린 줄이 있으면 "버리기/계속 고치기" 확인(`guardStep`).
- `QuestionRows`: 열린 줄 동작 단추를 오른쪽 모음으로(DOM 순서 저장→접기→지우기, 보이는 순서는 CSS order), 확인 시트 셋은 단추 한 줄·위험 단추 왼쪽·`focusTitle`, 옮김 알림 "{글}: {앞}번째에서 {뒤}번째로 옮겼어요.", `labels`(더하기 줄 글), `ondelete` 선택, `focusRowById`·`focusAdd` 내보냄. 안내 한 줄은 `finePointer()`로 터치/마우스 글을 고른다(문구 가안은 `owner-messages.ts`).
- 확인: check·lint·vitest 1423, `contribute-737` chromium-390 109건 통과. 만들기 2단계 390폭을 손으로 돌림(안내 한 줄, 12줄, 눌러 열기, 아래로 옮기기, 접기, 길게 눌러 끌기로 순서 바뀜, 밀어 빼기 + 되돌리기, 구역 끝 더하기 모두 동작).
- 남은 것: 마지막 질문 시트 주인용/참여자용, 보관 설명 한 줄, 실패 토스트(`onfail`), 가장자리 자동 스크롤 없음(명세에 없음, 위·아래로 옮기기가 대신), 5·6단계, td 시험 커밋 뒤 맞춤.

## 진행(12-25, 커밋 순서 5·6: 관리 이사와 죽은 코드 정리)
- `ManageSeason` 질문 보기는 `QuestionRows` 어댑터다. `call()`이 서버 응답(`ManageResult`)을 `ContributeResult`로 옮긴다(거절 코드 → `failOf`). 밀면 답 없음 "지우기"·답 있음 "보관하기", 열린 줄에는 "보관하기"·"지우기"·옮기기(`ListRow.actions` 신설). 보관 토스트는 열린 시즌만 "되돌리기"(`canUnarchive`: 닫힘·지난 시즌 아님), "보관한 질문" 묶음의 "다시 보이기"도 같다. 지우기는 200 + 시즌 전체를 그대로 `s`로 받는다. 마지막 보이는 질문은 `guardLast`/`onlast`로 안내 시트("시즌 지우기로" + "그대로 두기", 단추 한 줄·`focusTitle`). 보관·지우기·옮기기 실패는 `onfail` 토스트, [저장]·[더하기] 실패는 칸 아래. `QuestionRows`에 `onfail`·`ondelete`(선택)·`ListRow.archiveNote`·`deleteLine`, 열린 줄 단추 자리(오른쪽 반 칸 격자), `showLast()` 추가. 새 실패 종류 `holds_last_answer`·`refused`.
- 지움: `ReorderList.svelte`, 편집 모드 문구(`edit`·`editDone`·`removeName`·`handleName`·`liftedHint`·`editTitle`·`addTitle`·`lockedTitle` 등), 관리의 질문 고치기·더하기·지우기 시트, `QuestionEditSheet`의 구역·잠금 길(공개일 질문 전용), `.qcard` 등 스타일. QA 권고: `InviteSheet`의 읽는 곳 없는 `card.file`, `CARD_FILE` 주석.
- 문서: `docs/engineering/frontend.md`, `docs/architecture/web-client.md` 1-2 4번.
- 확인: check·lint·vitest 통과, `contribute-737` chromium-390 109건, 손으로 관리(M1NE-AAAA) 390폭: 열기·옮기기(`{zone_index}` 하나)·보관+되돌리기·지우기 확인 시트·지움이 동작하고 "지우기"가 가운데 선(195px)의 오른쪽(222px)이다. td 시험은 아직 커밋 전이라 flow-04·create-polish·season-manage-copy는 못 돌림.
- 남은 것: td 시험 커밋 뒤 맞춤(flow-04, create-polish, feedback-737/season-manage-copy, contribute-737), 320·1280폭과 WebKit 두 번 누름 확인.
