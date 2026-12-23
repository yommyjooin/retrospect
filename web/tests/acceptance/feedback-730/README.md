> 독자: frontend-dev(구현), qa-reviewer, PM. 작성: test-designer(이슈 #730 A 묶음), 2026-12-23. 명세 커밋 2698575b. 상태: 구현 전(실패가 정상).

# 인수 테스트: #730 A 묶음 (12-23 미리 보기 피드백, 0.11.0)

이 폴더의 파일은 구현이 고치지 않는다. 테스트가 틀렸다고 생각하면 고치지 말고 보고한다(`docs/engineering/testing.md`).

명세:
- `docs/design/flows/10-season-manage.md` 1단계 줄, "테마 칸 없앰 (12-21 #675, #730)", '요약 "이렇게 만들어요"' 줄 순서, "시즌 이름 칸" 동작 표(3단계에 들어옴 ~ 빈 이름 × 지난 시각), "빈 이름 검사의 때", 분기표 "3단계에 들어옴 × 빈 칸"·"시즌 이름 빈 칸으로 다음".
- `docs/design/flows/11-azit-diary.md` "쓰기 시트 높이 (12-23 #730)", "12/25 아지트 탭 화면"(목록 없음·시작하기), "시작하기 두 카드 (12-21 #644)", "기념품 셈".
- `docs/design/flows/07-after-reveal.md` "[질문] 칸: 접힌 줄과 펼침" 표 "내 얼굴", "내 얼굴과 고리의 가운데".
- 계약: `contracts/seasons.md` `POST /seasons`(`title` 1–40자 `invalid_title`, `theme` 그대로), `contracts/azits.md` `GET /me/azit`.
- 모양 값: 시작 카드는 시안 `design/explorations/677-azit-head/677-azit-head-2.html` `.stc`(그림과 글 사이 `gap: 12px`, 안쪽 `12px 14px`, 그림 48), `docs/design/system.md` 7절 "카드 안쪽"(가장 작은 좌우 12).

## 실행

| 명령(`web/`) | 하는 일 |
|---|---|
| `PW_PORT=4191 npx playwright test tests/acceptance/feedback-730 --project=chromium-390 --workers=1` | 이 폴더 e2e. 뷰포트는 파일이 정한다(390×844, 고리·시작 카드는 360×740도) |
| `npx vitest run tests/acceptance/feedback-730` | 모의 API(MSW) 기념품(`mock-keepsake.test.ts`) |

- 구현이 없으면 `--timeout=25000`이 빠르다.
- CI `--list`(`ci.yml`)와 `tests/rules/ci-steps.test.ts`에 이 폴더 파일을 넣는 것은 PM 일이다.

## 재는 법과 가정

- **가짜 API**는 있는 것을 고치지 않고 쓴다: 시즌 만들기 `../flow-04/fake-api.ts`(지금 = 서울 2026-12-08 10:00), 말풍선 `../azit-bubble/world.ts`(보통 판 키 `on`), 읽기 시트 `../flow-03/fake-api.ts`(나 = 털실, 질문 0·1에 내 답), 아지트 `../azit-tab/fake-api.ts`.
- **오류 상태**(`helpers.ts` `expectNameError`): 오류 줄(글 정확히 "시즌 이름을 적어 주세요.")이 보이고, 칸이 `aria-invalid="true"`, 칸의 접근 설명에 그 글이 있다. **오류 없음**(`expectNoNameError`): `aria-invalid`가 없거나 `"false"`, 그 글이 화면 어디에도 없다, 칸 설명에 없다.
- **빨강 없음**: 포커스를 푼 칸의 네 변 테두리 색이 글자를 적은 보통 칸과 같다(색 값을 정하지 않는다).
- **지난 시각**: 기기 선택기(터치 프로젝트)로 오늘 09:00(지금 10:00보다 앞). 지난 시각 오류 = 이름 오류 글이 없는 `role="alert"`(`../date-time-desktop/create.e2e.ts`와 같은 꼴).
- **시트 판**(`helpers.ts` `panelOf`): dialog 안에서 제목을 품고 올라가며 바탕이 칠해진 첫 요소(`../my-answer/sheet-height.e2e.ts`와 같은 규칙). "내용 높이" = 판에 `height:auto; min-height:0; max-height:none; flex:none`(위·아래를 둘 다 고정한 판이면 `top:auto`도)을 잠깐 주고 잰 높이와 지금 높이의 차이 1px 이하 + 판 안 보이는 내용 사이 가장 큰 빈틈 64px 이하. 재기 전에 판의 움직임이 끝나고 위·아래 끝이 두 번 같을 때까지 기다린다.
- **얼굴과 고리**(`read-sheet-me-ring.e2e.ts`): 펼침 단추(이름 "{질문}" 또는 "{질문}, 내 답 있음", `aria-expanded`) 안(없으면 부모·조부모 안)의 가장 바깥 `aria-hidden` 덩어리 중 얼굴 그림(img·canvas·svg·배경 그림, 12–64px)을 품은 것이 얼굴 묶음. 묶음의 자식 칸을 왼쪽부터 늘어놓아 맨 왼쪽이 내 얼굴 칸(07 "내 얼굴이 맨 앞"). 내 얼굴 그림 상자 = 그 칸 안 가장 작은 그림의 그림 칸(테두리·안쪽 여백 뺌). 고리 상자 = 다른 얼굴 칸을 숨기고 내 칸 둘레(6px 넓힘)를 dpr 2로 찍어, 금빛 색(토큰 `--gold`, `#F5C842`, 내 칸 요소·의사 요소의 테두리·외곽선·그림자 색 중 금빛)과 L1 거리 60 안인 픽셀을 품은 상자. 고리를 무엇으로 그리든 그린 픽셀로 잰다.
- **시작 카드**(`start-cards-shape.e2e.ts`): 카드 = 링크(이름 = 제목). 그림 = 카드 안 가장 바깥 `aria-hidden` 덩어리 중 12×12 이상, 가장 왼쪽. 글 상자 = 제목·설명 글 줄(Range)의 합. 화살표 = 그림·글 밖의 보이는 잎 요소·글자 마디 중 가운데가 글 오른쪽 끝보다 오른쪽인 것의 가장 오른쪽. 클래스 이름을 보지 않는다.
- **모의 API**: Playwright 빌드(`npm run build` → `preview`)에는 MSW가 들어가지 않는다(`vite.config.ts` "모의 API worker는 개발 서버에서만"). 그래서 15번은 화면 대신 화면이 읽는 모의 응답을 `msw/node`로 본다(`../azit-tab/mock-azit-states.test.ts` 방식). 시작 카드는 `GET /me/azit` `keepsakes`가 빈 목록일 때만 나온다(`../azit-tab/start-cards.e2e.ts`가 본다).
- 기다림은 조건으로만 한다(단계 제목, 칸 수, 움직임 끝, 상자 두 번 같음). 시간을 정해 두고 기다리지 않는다.
