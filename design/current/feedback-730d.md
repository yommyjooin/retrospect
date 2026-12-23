# 12-23 미리 보기 피드백 시안 (#730)

독자: 대표·PM·frontend-dev. 상태: 시안(대표가 고름 대기). 주인: designer. 파일: `feedback-730d.html`(390 폭 조각, 항목마다 안 나란히).

참고: `docs/design/flows/16-owner-decisions.md`(#675 바탕 채움·눌림, #691 도구 알약), `docs/design/system.md` 1-3·5-1·8-3·9-8, 앱 `ReadSheet.svelte`·`ManageSeason.svelte`·`PixelIcon.svelte`(읽기만). 새 레퍼런스 없음: 모든 안이 앱 안 기존 부품의 값 조정이다.

| 항목 | 안 | 추천 |
|---|---|---|
| 2 질문 보고 쓰기 | 지금 / A 도구 알약 36(누름 48) / B 글자 링크 / C 연필+글자 줄 | A |
| 3 "나" 고리 | 지금 / 3a 가운데 맞춤 / 3b-1 가운데+검은 바깥 테두리 없음 / 3b-2 +종이 틈 | 3b-1 |
| 4 질문 줄 간격 | 지금(8·2) / 4A(14·8) / 4B(18·10) | 4A |
| 8b 날짜 표 | 지금 / 8A 요일 줄임+시각 숫자 / 8B 이름 위·값 아래 / 8C 날짜·시각 두 줄 | 8B |
| 10 안내 글 | 지금 16 / A 14·tx-sub / B 14·tx-meta / C 13·tx-meta | A (`--t-note`) |
| 14 연필 | 새 12×12 기존 연필 하나 | 결정 반영 |

## 10번 토큰안
- 새 토큰 `--t-note: 400 var(--fs-2)/1.6 var(--f-body)`, 색 `--tx-sub`. `system.md` 9-8 "보조 문장"(16)을 "안내 글"(14)로 바꾼다. `tokens.css`와 `a4-base.css`에 함께 넣어야 tokens-match가 맞는다.
- 바뀌는 화면 9곳: 시즌 관리, 프로필 수정, 계정 삭제, 로그인 시트, 처음 화면, 읽기 시트(혼자 시즌 안내), 더보기, 글쓰기, 시즌 만들기(누가 카드). 자리는 html 표.
- 안 바뀜: 시트·창 맨 위 설명(.lead·ConfirmWindow, 결정 앞에서 읽는 문장). 안내가 두 줄을 넘으면 16 규칙(`system.md` 1-5 7항)과 부딪치니 두 줄 안으로.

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
