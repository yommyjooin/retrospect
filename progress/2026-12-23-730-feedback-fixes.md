# 2026-12-23 — #730 A 묶음 1차 구현 (테마 칸·빈 이름 오류·시작 카드·모의 기념품)

- **한 일**:
  - 시즌 만들기 1단계 테마 칸·요약 테마 줄·`theme` 초안·`THEME_MAX`·`themeLabel`·세트별 `theme` 문구를 지움. 요청은 늘 `theme: null`(`create.ts`).
  - 시즌 이름 빈 칸 오류: 검사는 3단계 "다음"을 누를 때만(`CreateSeason.svelte` `next`). 단계를 옮기면(`show`) 이름 오류를 지움. 오류가 보인 뒤에는 앞뒤 공백을 뺀 값이 비지 않을 때만 지움(`NameField`의 `onedit(value)`). 오류가 둘이면 화면에서 가장 위에 있는 오류 칸으로 포커스(`[data-error-focus], [aria-invalid="true"]` 중 문서 순서 첫 번째, 공개일 줄이 이름 칸보다 위).
  - 아지트 시작 카드 클래스를 `.start-card`로 나눔(기념품 카드 `.card`와 겹침 해소). 기념품 `.tx`는 `.item .tx`로 범위를 좁힘.
  - 모의 API `myKeepsakes()`가 `J01N-*`(나만 보는 답만 있는 J01N-CCCC 빼고)를 기념품으로 셈: 공개가 지났으면 받은 것, 공개 전 J01N-AAAA는 같은 해 받은 것이 없을 때 곧 올 것(계약 "기념품 셈" 그대로).
- **결정과 이유**:
  - 포커스는 컴포넌트 참조가 아니라 오류 표시 속성 첫 번째로 보냄. 이유: 다른 `.svelte`의 `export function`은 eslint 타입이 `any`가 되어 lint가 막고, 속성 찾기가 순서 규칙(위쪽 우선)을 그대로 따른다.
  - 모의 기념품은 쓰던 번호(`isKnownAccount`, `auth.ts`)만. 이유: `azit-visit/mock-azits.test.ts`(번호 5010, 새 계정)가 "답 없는 시즌 주인은 기념품 없음"을 기대하고, `feedback-730/mock-keepsake.test.ts`(번호 0000)는 있음을 기대한다. 두 시험이 같은 모의에서 모두 맞으려면 계정을 가르는 수밖에 없다. 고정 계정(4891–4895)은 `fixedKeepsakes()`가 먼저라 그대로다.
- **2차(main·#726 합친 뒤)**:
  - 말풍선 쓰기 시트: `BubbleSheet.svelte`의 `tall`을 `size="fit"`으로(내용 높이, 저장 줄은 이미 `foot`이라 스크롤 밖 맨 아래).
  - 읽기 시트 접힌 줄 내 얼굴: `ReadSheet.svelte` `.fa`가 그림(28)을 안쪽 칸(24)에 넣을 때 칸이 그림 크기로 늘어 오른쪽 아래로 삐졌다. `grid-template: minmax(0, 1fr)`로 칸을 고정해 그림 가운데를 칸 가운데에 맞춤. 고리 모양은 그대로.
- **남은 일(2차 전 기록, 끝남)**: `bubble-sheet-height.e2e.ts`(BubbleSheet 시트 높이), `read-sheet-me-ring.e2e.ts`(#723 읽기 시트 코드). #723·#726이 main에 들어간 뒤. 두 시험은 지금 실패한다.
- **막힌 것**: 없음.
- **다음 시작점**: `web/src/lib/features/azit/BubbleSheet.svelte`(main 최신으로 옮긴 뒤), `web/tests/acceptance/feedback-730/README.md` 10–13절.

## QA 반려 뒤(3차)
- 모의 기념품: 번호로 `keepsakes`만 가르던 것을 바꿨다. J01N-* 자체를 쓰던 번호 계정(`isKnownAccount`)에만 둔다: 시즌 탭(`myJoined()`), 요약·초대·reveal-seen·답 목록(`myJoinedByCode`), 기념품이 모두 같은 기준이다. 처음 오는 번호는 시즌 탭·기념품 어디에도 없다. 이유: 모든 계정에 같은 페르소나를 주면 새 계정 시험(`azit-visit` `season_owner_without_answers_has_no_keepsakes`)이 깨지고, 번호별로 가르되 한 곳에서 가르면 화면끼리 어긋나지 않는다. 가장 작은 변경이다.
- 이어진 누름: 시즌 만들기 아래 주 버튼(다음·시즌 만들기)은 click `detail >= 2`를 버린다(`CreateSeason.svelte` `isRepeatPress`). 키보드(`detail` 0)는 그대로. 단추를 끄거나 타이머를 쓰지 않는다.
- `frontend.md`: 시트 높이 규칙에 말풍선 쓰기 시트(내용 높이) 예외 없음 서술, 모의 기념품 줄.

## QA (12-23, qa-reviewer)

- 1차 반려: 모의 기념품이 새 번호에서 어긋남, frontend.md 시트 높이 줄, 노트 문장. ci-steps 포맷(PM)도 되돌림.
- 2차 통과(HEAD 93e50338): 반려 세 건 풀림, 뮤테이션 R1·R3 죽음, R4는 같은 결과 뮤턴트.
- 남은 것: 이어진 누름 규칙(click `detail` ≥ 2)은 Playwright WebKit 터치 두 번 누름(`detail` 1, 1)을 막지 못한다. 마우스와 Chromium 터치는 막는다. 후속 이슈로 넘김(PM 판단 12-23). 실기기 아이폰 확인 필요.
- 권고(후속): 모의 `GET /azits/{nickname}`도 계정 기준을 맞춤, frontend.md "1111" 줄, 같은 단계 안 두 번 누름의 포커스(planner).
