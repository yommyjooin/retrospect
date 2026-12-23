# 12-23 미리 보기 피드백 시안 (#730)

독자: 대표·PM·frontend-dev. 상태: 시안(대표가 고름 대기). 주인: designer. 파일: `feedback-730d.html`(390 폭 조각, 항목마다 안 나란히).

참고: `docs/design/flows/16-owner-decisions.md`(#675 바탕 채움·눌림, #691 도구 알약), `docs/design/system.md` 1-3·5-1·8-3·9-8, 앱 `ReadSheet.svelte`·`ManageSeason.svelte`·`PixelIcon.svelte`(읽기만). 새 레퍼런스 없음: 모든 안이 앱 안 기존 부품의 값 조정이다.

| 항목 | 안 | 추천 |
|---|---|---|
| 2 질문 보고 쓰기 | 지금 / A 도구 알약 36(누름 48) / B 글자 링크 / C 연필+글자 줄 | A |
| 3 "나" 고리 | 지금 / 3a 가운데 맞춤 / 3b-1 가운데+검은 바깥 테두리 없음 / 3b-2 +종이 틈 | 3b-1 |
| 4 질문 줄 간격 | 지금(8·2) / 4A(14·8) / 4B(18·10) | 4A |
| 8b 날짜 표 | 지금 / 8A 요일 줄임+시각 숫자 / 8B 이름 위·값 아래 / 8C 날짜·시각 두 줄 | 8B |
| 10 안내 글 | 지금 16 / A 14·tx-sub / B 14·tx-meta / C 13·tx-meta | A (`--t-note`), 정함 |
| 14 연필 | 새 12×12 기존 연필 하나 | 결정 반영 |

## 14번
- 지우개 달린 연필(`pencil-tool`) 사용처: `MyAzit.svelte` 말풍선 편집 단추 한 곳. 새 그림 경로(12×12칸, 칸 2px=24px): `M10 0h2v1h-2zM9 1h3v1H9zM8 2h4v1H8zM7 3h4v1H7zM6 4h4v1H6zM5 5h4v1H5zM4 6h4v1H4zM3 7h4v1H3zM2 8h4v1H2zM1 9h3v1H1zM1 10h2v1H1zM0 11h1v1H0z`.
- "12×12"를 칸 수로 읽었다. 7×7 연필 중 글자와 함께인 곳(읽기 시트 `.wline`)은 12×12로 바꾸는 것을 제안.

## 원칙 점검
점수·진행·랭킹 없음. 공개 전 내용 없음(공개 후 읽기 시트만). 터치 48 이상, 글자 13 이상, 점검 0건(fir·night).

## 정함 기록 (12-23 대표 답, 원문)

"2번: a에서 연필을 더 작은 크기로 줄여줘. 글자와 같은 크기로. 그리고나서 a,b,c 중에 정하려는데 전체 스크린이랑 같이 보여줘. 3번: 3b-1 4번: 4a 8b번: 8b 10번: (PM이 따로 조사) 14번: 기존연필을 더 작은 크기로 글자와 같은 크기로 해다시 그려줘"

- 2번: 안 A의 연필을 글자 크기로 줄였고 A·B·C를 [함께한 사람] 탭 전체 화면 390×844로 놓았다(html 2절). 고르기 대기. 추천 A.
- 14번: 글자 곁 연필은 8칸 × 칸 2px = 16px. 이유: 곁 글자 16(`--t-button-s`)·알약 라벨 14의 한글 높이에 맞고 칸 2px을 지킨다. 12칸(24px)은 대표가 크다고 봄. 글자 없는 연필(더보기 배지)은 7×7 × 3px 그대로.
- 3번 3b-1, 4번 4A, 8번 8B: 정함. frontend-dev가 바로 쓸 값은 아래 표.

| 항목 | 값 |
|---|---|
| 3b-1 얼굴 | `.fa` 28 × 28 `border-box`, 2px `--ink` 테두리, 원, `--paper2` 바탕, `overflow:hidden`. 얼굴 그림 `PersonIcon` `cell=2`(28px)를 칸(안쪽 24)의 가운데에 둔다: `.fa` 안에서 `position:absolute; left:-2px; top:-2px`(양쪽 2px씩 잘림). 지금은 `display:grid; place-items:center`가 넘칠 때 왼쪽 위 기준으로 서서 오른쪽 아래로 치우친다 |
| 3b-1 "나" 고리 | `.fw.mine .fa { box-shadow: 0 0 0 3px var(--gold) }` 한 겹만. 지금 값 `0 0 0 2px var(--gold), 0 0 0 4px var(--ink)`의 검은 바깥 테두리를 뺀다. 얼굴의 안쪽 2px `--ink` 테두리는 그대로. 겹침(`margin-right:-6px`)·`z-index:2`·내 얼굴 `margin-right:0`은 그대로 |
| 4A 질문 줄 | `.qfold`의 `padding: 8px 0` → `14px 0`. `.tx`의 `gap: 2px` → `8px`(질문과 얼굴 묶음 사이). 줄 높이 68 → 86. 구분선 `1px solid var(--hair)`, `min-height: var(--row-h)`, 접힌 줄 구조는 그대로. 공개일 질문 카드 안 줄도 같은 `.qfold`라 함께 바뀜 |
| 8B 정보 표 줄 | `.row`(시즌 이름, 질문, 공개일, 공개일 질문, 지난 시즌으로, 누가 모두)를 두 층으로: `display:grid; grid-template-columns: 1fr 18px; grid-template-areas: "k k" "v a"; gap: 2px 8px; min-height: 72px; align-content:center; padding: 10px 14px`. `.key`(`--t-label`, 너비 `auto`, 영역 k), `.val`(`--t-body`, 영역 v), 화살표 `.arr`(영역 a, 세로 가운데). 잠긴 줄은 화살표 없이 `1fr`. 요소 순서와 `aria-label`은 그대로. 날짜 글자는 `dayLabel`+`timeLabel` 그대로(`day.ts` 변경 없음) |
| 14 연필 | `PixelIcon`에 새 글리프(예 `pencil-text`): 8칸 × 칸 2px = 16×16, 경로 `M6 0h2v1H6zM5 1h3v1H5zM4 2h3v1H4zM3 3h3v1H3zM2 4h3v1H2zM1 5h3v1H1zM1 6h2v1H1zM0 7h1v1H0z`. `pencil-tool`(지우개 연필)과 `BOX`의 12칸 예외를 지운다. 쓰는 곳: 아지트 "말풍선 편집" 단추, 읽기 시트 "이 질문에 답 쓰기" 줄(`.wline`), (2번이 A나 C면) "질문 보고 쓰기" |

system.md 바뀐 줄: 7절 "픽셀 그림" 끝에 글자 곁 연필 규칙 한 줄을 더했다. 3b-1·4A·8B는 system.md에 이미 있는 규칙을 바꾸지 않는다(얼굴 묶음·질문 줄·정보 표 값은 `docs/design/flows/07`·`10`, planner 몫. 아래 PM 제안).

## 10번 정함 기록 (12-23 대표)

PM "14 (A)로 진행할까요?" → 대표 "ㅇㅇ". 정함: 안내 글(설명·안심·주의 문장)은 14px / 400 / 줄 간격 1.6 / `--tx-sub`, 토큰 `--t-note`. 13(`--t-meta`)은 시각·개수·탭 라벨 같은 한 줄 메타에만.

바뀌는 곳(첫 표 8화면, 전체는 아래 최종 표. 코드는 `origin/main` 읽기만, 줄 번호는 이 날짜):

| 화면 | 자리 | 문구 | 지금 | 바꿀 토큰 |
|---|---|---|---|---|
| 시즌 관리 | `ManageSeason.svelte:920` `.note` | 닉네임만 보이고, 휴대폰 번호는 시즌 주인에게도 보이지 않아요. / 질문이 30개라, 하나를 빼야 다시 보이게 할 수 있어요. | `--t-body` / `--tx-sub` | `--t-note` / `--tx-sub` |
| 프로필 수정 | `ProfileEdit.svelte:727` `.once` | 한 번만 바꿀 수 있어요. / 이미 바꿨어요. | `--t-body` / `--tx-sub` | `--t-note` / `--tx-sub` |
| 계정 삭제 | `DeleteAccount.svelte:442` `.note` | 나 말고 아무도 답을 남기지 않은 내 시즌이에요. / 다른 사람의 답이 있어 남고… | `--t-body` / `--tx-sub` | `--t-note` / `--tx-sub` |
| 계정 삭제 | `DeleteAccount.svelte:443` `.meta` | 남은 시간 | `--t-body` / `--tx-sub` | `--t-meta` / `--tx-meta` (시각이라 13) |
| 로그인 시트 | `LoginSheet.svelte:663` `.note` | 처음 로그인한 방법으로 다시 들어와야 내 답이 보여요. / 지금은 로그인할 수 없어요. | `--t-meta` / `--tx-meta` | `--t-note` / `--tx-sub` (13에서 14로 커짐) |
| 로그인 시트 | `LoginSheet.svelte:659` `.lead` 중 믿음 문구(`phoneTrust`, `nicknameLine`) | 번호는 로그인에만 쓰고, 다른 사람에게는 닉네임만 보여요. / 다른 사람에게는 이 이름만 보이고, 나중에 바꿀 수 있어요. | `--t-body` / `--tx-sub` | `--t-note` / `--tx-sub`. 같은 `.lead`를 쓰는 다른 줄(`loginLine` 등)은 16이라 클래스를 하나 나눈다 |
| 로그인 시트 | `LoginSheet.svelte:667` `.meta` | 남은 시간 | `--t-body` / `--tx-sub` | `--t-meta` / `--tx-meta` |
| 처음 화면 | `Landing.svelte:176` `.note` | 처음 로그인한 방법으로 다시 들어와야 내 답이 보여요. | `--t-meta` / `--tx-meta` | `--t-note` / `--tx-sub` |
| 읽기 시트 [함께한 사람] | `SoloNote.svelte:46` `.note` | 혼자 쓰는 시즌이에요. 함께 쓰려면 링크 시즌으로 바꿀 수 있어요. | `--t-body` / `--tx-sub` | `--t-note` / `--tx-sub` |
| 글쓰기 | `PaperWriter.svelte:653` `.w` | 나만 보는 답이에요 · 닫힌 시즌이라 고칠 수 없어요 등 | `--t-body` / `--tx-sub` | `--t-note` / `--tx-sub` |
| 시즌 만들기 | `WhoCards.svelte:64` `.line` | 링크를 받은 친구들과 함께 남겨요. / 혼자 돌아보는 시즌이에요. | `--t-body` / `--sub` | `--t-note` / `--tx-sub` |

경계:
- 13으로 둘 것: 남은 시간, 쓴 날, 탭 라벨, 개수 같은 한 줄 메타(`--t-meta`).
- 16으로 둘 것: 시트·확인 창 맨 위 설명(`.lead`·`.dlead`·`ProfileEdit .sline`·`ConfirmWindow .line`·`MoreScreen` 로그아웃 시트 `.line`), 빈 상태·오류·불러오기 실패 문장, 답·질문·한마디(대표 이의 없음, 12-23).
- 안내 글이 두 줄을 넘으면 16(`system.md` 1-5 7항).

토큰 값(`web/src/lib/ui/tokens.css`는 frontend-dev 몫): `--t-note: 400 var(--fs-2) / var(--lh-body) var(--f-body);`. `design/current/a4-base.css`에는 이미 넣었다. `tests/rules/tokens-match`가 `:root` 변수를 정확히 맞추므로 tokens.css에 같은 줄이 들어가기 전에는 실패한다. 두 변경을 같은 PR 흐름으로 합쳐야 한다.

### 10번 최종 표 (13·14 전수 분류, 12-23)

대표 원문: "남은시간은 … 13으로 가야지"(남은 시간 13). "1,2 둘다 제안대로"(1 = 세트 카드 `.tline` 14, 2 = 아지트 방 `.q` 13 그대로). 시트·확인 창 위 설명은 16 유지(대표 이의 없음). 기준: 읽는 문장(설명·안내·안심)은 14 `--t-note`, 시각·개수·짧은 라벨 한 줄은 13 `--t-meta`. 위 8화면 표와 아래 A를 합친 것이 바꿀 곳 전체다(코드는 `retro-730f` 읽기만).

**A. 14 `--t-note`로 바꿈 (16개 자리)**: 시즌 관리 `ManageSeason .note` / 프로필 수정 `ProfileEdit .once` / 계정 삭제 `DeleteAccount .note` / 로그인 시트 `LoginSheet .note`(13→14)와 `.lead` 중 `phoneTrust`·`nicknameLine` / 처음 화면 `Landing .note`(13→14) / 읽기 시트 `SoloNote .note` / 글쓰기 `PaperWriter .w`와 `.tn`(13→14, 임시 글 안내) / 시즌 만들기 `WhoCards .line`와 세트 카드 `CreateSeason .tline`(13→14, 카드 제목 16 + 설명 14) / 아지트 시작 카드 `MyAzit .start-card .tx span`(13→14) / 말풍선 쓰기 시트 `BubbleSheet .hint`(13→14) / 질문 순서 `ReorderList .hint`(13→14) / 다이어리 시즌 안 `diary/SeasonPage .note`(13→14).

**B. 13 `--t-meta` 그대로 또는 내림**: 남은 시간(`DeleteAccount .meta`, `LoginSheet .meta`: 16→13) / 날짜(읽기 시트 `.d`, 넘겨보기 `.meta`, 목록 카드 `.dm`, 한 장 `.meta`, 한마디 `.cd`, 시즌 머리 `.day`, 기념품 `.line`, 아지트 방 `.m`) / 꼬리표·라벨(나만 보는 답 `.pv`·`.pvl`, 공개일 질문 `.rq`, 도착 `.pmark b`, 아지트 링크 `.azit`, 오늘 `.tag`, 숨긴 한마디 보기 `.more`) / 개수(`+n` `.plus`, `NameField .count`, `BubbleSheet .count`, 외 n개 `.more`) / 칩(`SeasonTab .chip`) / 이름표 보조 줄(`ManageSeason .nm`, `RevealedYard .ntag small`) / 도장·표(`Stamp .pmk`, `Scene .me`, 다이어리 표지 `.cst`·`.band`) / 탭 라벨(`TabBar a`) / 아지트 방 질문 미리보기 `.q`(13 그대로, 대표 결정).

**16 그대로**: 시트·확인 창 맨 위 설명(`.lead`·`.dlead`·`ProfileEdit .sline`·`ConfirmWindow .line`·더보기 로그아웃 시트 `.line`), 빈 상태·오류·불러오기 실패 문장, 답·질문·한마디.
