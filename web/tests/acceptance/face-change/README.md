> 독자: frontend-dev(구현), qa-reviewer, PM. 작성: test-designer(이슈 #487), 2026-12-17(12-17 대표 결정 뒤 둘째 판). 셋째 판(#542, 12-17): 얼굴은 그림 + 배지 버튼 하나, "닉네임 바꾸기"는 칸을 고쳤을 때만. 명세 커밋 033d8b0. 상태: #542 부분은 구현 전(실패가 정상).

# 인수 테스트: 더보기 프로필(② + 연필 배지 ㉠)과 프로필 수정 #487

이 폴더의 파일은 구현이 고치지 않는다. 테스트가 틀렸다고 생각하면 고치지 말고 보고한다(`docs/engineering/testing.md`).

명세: `docs/design/flows/12-more.md` "더보기 프로필과 프로필 수정"(커밋 51b8866: 상태, 프로필 덩어리, 진입 판단, 화면 순서 1–6, 분기표 셋, 경계, 스크린리더). 계약 `contracts/answers.md`(커밋 9a0d6cf) `GET /me/profile {nickname, icon, nickname_changeable, icon_changeable}`, `PUT /me/nickname`(변경권 1장, 응답 `{nickname, nickname_changeable}`, `nickname_change_unavailable`), `POST /me/icon-candidates`, `PUT /me/icon`. 문구 `docs/content/face-change-copy.md`(커밋 8f26ba4)의 추천 굵은 글, 칸 아래 오류는 `nickname-change-copy.md` 5절. 앞 판(얼굴 바꾸기 화면 따로, 닉네임 바꾸기 화면 따로)은 12-17 대표 결정으로 덮었다.

## 실행

| 명령(`web/`) | 하는 일 |
|---|---|
| `npx playwright test tests/acceptance/face-change --project chromium-390` | 이 폴더, 한 프로젝트 |

## 테스트 방식

- 가짜 API: `fake-api.ts`의 `installProfileApi`. 공용 `../nickname-change/fake-api.ts`(계약 동작 전부)를 띄우고 기본값만 준다: 닉네임 `ME`("털실"), 얼굴 `OLD_ICON`, 두 변경권 1장, 후보 묶음 `batch(0)`, `batch(1)`, …. 옵션 `iconTickets`·`nicknameTickets`로 4가지 조합을 만든다.
- 시나리오: `api.on(key, …)`, `api.takeIconByAnotherAccount(icon)`(다음 저장 `409 icon_taken`), `api.changeIconFromAnotherDevice(icon)`·`api.changeNicknameFromAnotherDevice(name)`(그 변경권 0, 값 바뀜), `api.loggedIn = false`(다음 요청 `401`).
- 후보: 묶음 b의 j번 = `candidate(b, j)`. 화면 낭독 이름 앞부분("머리색 머리 모양 머리, 옷 색 옷")이 묶음 안·앞뒤 묶음·지금 얼굴(`OLD_ICON`)과 모두 다르다. 화면의 새 얼굴은 `role=img` 이름 "새 얼굴: …"으로, 보기의 지금 얼굴은 "내 사람 아이콘: …" 또는 "지금 얼굴: …"으로 본다(`../flow-01/helpers.ts` `lookWordsUpToOutfit`).
- 두 영역을 묶는 요소(그룹·섹션)는 보지 않는다(라벨을 보일지는 designer). 영역은 그 영역에만 있는 것으로 가린다: 얼굴 = `button` "얼굴 바꾸기"·"다른 얼굴"·"이 얼굴로 바꾸기"·"그만두기", 닉네임 = `textbox` "닉네임". `button` "닉네임 바꾸기"는 칸을 고쳤을 때만 있으므로 영역을 가리는 데 쓰지 않는다(#542). 잠김은 "그 영역의 버튼·칸이 없고 값이 보인다" + 화면의 "이미 바꿨어요." 줄 수로 본다.
- 그림이 어느 아이콘에서 왔는지(더보기 큰 얼굴, 마당 얼굴 장식, 답 카드)는 머리색 픽셀 수로 본다(`../flow-01/helpers.ts` `colorCounts`). 새 얼굴의 머리색이 9점 이상 있고 전 얼굴의 머리색은 0점이어야 한다.
- 더보기 큰 얼굴은 "화면 위쪽 절반의 80px 이상 그림 요소 하나"로 찾는다(요소 종류는 정하지 않았다).

## 완료 기준을 확인하는 방법 (`everywhere.e2e.ts`)

- 흐름 03 가짜 API(`../flow-03/fake-api.ts`, 공개 후 마당, 내 답 있음)를 고치지 않고 띄운 뒤 그 인스턴스의 `iconOf(나)`와 `GET /auth/me`·`GET /me/profile`·`POST /me/icon-candidates`·`PUT /me/icon`·`PUT /me/nickname`만 덮는다. 가짜 서버의 "내 지금 얼굴·닉네임"은 하나이고 PUT만 바꾼다. `PUT /me/nickname`은 내 답의 쓴 사람 이름도 바꾼다(계약 "그 계정의 모든 답의 `author_nickname`").
- 프로필 수정에서 바꾼 뒤 마당 얼굴 장식, 읽기 시트 답 카드, [함께한 사람] 줄이 새 얼굴·새 닉네임인지, 예전 닉네임이 남지 않는지, 새로고침 뒤에도 그런지 본다.
- 진짜 서버를 띄우는 웹 e2e는 레포에 없다. 서버 쪽 "다음 요청부터 새 얼굴·새 닉네임"은 서버 인수 테스트 몫이다. 다이어리는 넣지 않았다(`contracts/diary.md`에 얼굴이 없다, 12-17 PM 결정).

## 구현이 맞춰야 할 공개 이름

| 화면 | 요소 | 셀렉터 | 근거 |
|---|---|---|---|
| 더보기 | 프로필 덩어리 링크 | `link` 이름 정확히 "프로필 수정, 닉네임 {닉네임}". 글 "닉네임"과 닉네임이 보인다. 큰 얼굴이 링크 안, `aria-hidden` 안. 안에 이름 있는 그림 없음. 상자 ≥ 120 × 170. 누르면 `/more/profile`. 이름이 "프로필 수정"으로 시작하는 링크·버튼은 하나뿐 | flows 진입 판단·스크린리더, copy 6 |
| 더보기 | 고칠 것 없음·불러오는 중·실패 | 위 링크 없음. 고칠 것 없음이면 닉네임 글과 큰 얼굴(링크 밖, `aria-hidden`)이 보인다. 실패에 `alert` 문장 없음 | flows 프로필 덩어리 |
| 더보기 | 짓기 전 | 큰 얼굴 없음, 줄 이름 정확히 "닉네임, 정하기" | flows 프로필 덩어리 |
| 더보기 | 없는 것 | 이름이 "얼굴 바꾸기"이거나 "닉네임 바꾸기"로 시작하는 링크·버튼 | 12-17 한 링크 |
| 프로필 수정 | 제목 | `heading` "프로필 수정", 처음 포커스 | copy 1, flows 스크린리더 |
| 프로필 수정 | 머리 ← | `button`·`link` 이름 정확히 "프로필 수정 그만두기" | copy 1 |
| 프로필 수정 | 한 줄 | 고칠 수 있는 영역마다 "한 번만 바꿀 수 있어요."를 담은 글 하나(앞에 "얼굴은" 등이 와도 된다). 잠긴 영역마다 글 정확히 "이미 바꿨어요."(마침표 없어도 된다) | copy 2·3 |
| 얼굴 영역 | 지금 얼굴 | 잠김일 때만 `role=img`, 이름 "내 사람 아이콘: {설명}" 또는 "지금 얼굴: {설명}"(모호한 점 2). 고칠 수 있음에는 이 그림이 없다(그림은 아래 버튼 안, `aria-hidden`). 잠김의 그림은 눌러도 아무 일이 없다 | copy 6, flows 스크린리더(#542) |
| 얼굴 영역 | 버튼 | `button` 이름 정확히 "얼굴 바꾸기" 하나 = 얼굴 그림 + "바꾸기" 배지(#542). 이름은 `aria-label`, 보이는 글자 없음(`innerText` 빈 값), 안에 이름 있는 그림 없음, 부위 설명을 읽지 않음, 버튼 안 그림이 지금 얼굴(머리색 픽셀). 접근 가능한 설명에 "한 번만 바꿀 수 있어요.". 얼굴 고르기 동안 이 버튼은 없다. 얼굴 고르기에서 "다른 얼굴", "이 얼굴로 바꾸기", "그만두기". 잠김에는 이 버튼이 모두 없다(꺼진 버튼도 두지 않는다) | copy 2, flows 스크린리더 |
| 얼굴 영역 | 새 얼굴 | `role=img`, 이름 "새 얼굴: {설명}". 불러오는 중·처음 후보 실패에는 없다. "다른 얼굴" 뒤 알림 줄(`aria-live`·`status`)에 같은 문장 | copy 6 |
| 얼굴 영역 | 처음 후보 실패 한 줄 | 글 정확히 "얼굴 받기가 실패했어요. '다른 얼굴'을 눌러 다시 받아 주세요." | copy 2(49) |
| 닉네임 영역 | 칸 | `textbox` 이름 정확히 "닉네임", 지금 닉네임이 채워짐, 20자까지. 접근 가능한 설명에 "한 번만 바꿀 수 있어요.". 칸 아래 오류는 `role=alert`이고 `aria-describedby`로 잇는다 | copy 3, flows 스크린리더 |
| 닉네임 영역 | 버튼 | `button` "닉네임 바꾸기". 칸 값이 지금 닉네임과 글자까지 같으면 없다(꺼진 버튼도 없다). 한 글자라도 다르면(대소문자·띄어쓰기만, 빈 칸·띄어쓰기만 포함) 보이고 켜져 있다. 나타날 때 알림 줄(`aria-live`·`status`·`alert`)에 이 이름이 없다. 칸에서 Tab 하면 이 버튼(칩이 없을 때) | copy 3, flows 분기표·스크린리더(#542) |
| 닉네임 영역 | 잠김 | 칸·"닉네임 바꾸기" 없음, 닉네임 글자만 정확히 보임 | copy 3 |
| 닉네임 영역 | 제안 칩 | `role=group` 이름 "닉네임 제안" 안의 `button`들 | copy 3 |
| 시트 둘 | 대화 상자 | `role=dialog` 하나, `aria-modal="true"`, 제목 `heading` "얼굴을 바꿀까요?" / "닉네임을 바꿀까요?"(열면 포커스), 한 줄 정확히 "한 번만 바꿀 수 있어서, 바꾸면 되돌릴 수 없어요.", `button` "바꾸기"·"취소"·"닫기". 보내는 중 "취소"·"닫기" `disabled`, Escape·바깥 누르기도 닫지 않는다 | copy 4 |
| 얼굴 시트 | 두 얼굴 | `role=img` 이름 "지금 얼굴: …" 하나, "바꿀 얼굴: …" 또는 "새 얼굴: …" 하나(모호한 점 3) | copy 6 |
| 닉네임 시트 | 새 닉네임 | 칸 값 그대로의 글. "30일" 글 없음 | copy 4-2 |
| 시트 | 바깥 누르기 | 화면 위쪽 가운데(x = 폭/2, y = 40)를 누르면 가림막을 누른 것 | 옛 닉네임 시트와 같음 |
| 토스트 | 글 | `role=status` 안에 copy 5 문장: "얼굴을 바꿨어요", "닉네임을 바꿨어요", "이미 얼굴을 바꿨어요", "이미 닉네임을 바꿨어요", "그 얼굴은 방금 다른 사람이 받아서, 새 얼굴로 바꿨어요", "새 얼굴을 받지 못했어요", "얼굴을 바꾸지 못했어요", "닉네임을 바꾸지 못했어요", "프로필을 불러오지 못했어요", "잠시 뒤에 다시 시도해 주세요." | copy 5 |
| 토스트 | 버튼 | `button` "다시 시도하기". "되돌리기"는 어디에도 없다 | copy 5, 12-17 대표 |

## 파일과 명세

| 파일 | 덮는 명세 |
|---|---|
| `profile.e2e.ts` | 프로필 덩어리: 고칠 것 있음 3가지 = 링크 하나·`/more/profile`, 큰 얼굴이 링크 안·`aria-hidden`, 120 × 170, 큰 얼굴 = `icon`, 더보기는 후보를 부르지 않음, 따로 된 얼굴·닉네임 링크 없음, 고칠 것 없음 = 링크 아님·눌러도 더보기, 짓기 전, 불러오는 중, 실패(문장 없음), 다시 열면 다시 부름 |
| `screen.e2e.ts` | 화면 순서 1–6: 4가지 조합 중 셋의 영역 모양과 한 줄 수, 얼굴 버튼(그림 + 배지, `aria-label`만, 보이는 글자 없음, 안에 지금 얼굴), 잠긴 얼굴 그림은 버튼 아님, 고르는 동안 얼굴 버튼 없음, 처음 포커스, 영역 순서, `aria-describedby`, 열 때 후보를 부르지 않음, 불러오는 중 꺼짐, ← = 더보기·적던 값 버림·보내지 않음, 48px. 얼굴 고르기(그때 처음 후보 요청, 불러오는 중, 지금 얼굴 아님, 다른 얼굴·알림 줄·8개 뒤 다시 받기, 그만두기, 새로고침 = 보기, `iconDraft` 안 씀). 얼굴 시트(모달·문구·두 얼굴·포커스·닫기 다섯 길). 얼굴 성공(보인 얼굴 `PUT` 하나, 머묾 + 잠김 + 토스트 + 되돌리기 없음, 적던 닉네임 그대로, 응답 값으로 잠김, `GET /me/profile` 다시, 닉네임 잠김이면 더보기 + 토스트 + 링크 없음, 두 번 눌러도 하나, 보내는 중 꺼짐). 두 항목 잇달아(얼굴 → 닉네임, 닉네임 → 얼굴, 한 번 누름에 한 요청) |
| `nickname.e2e.ts` | 닉네임 영역: 미리 채움·같으면 버튼 없음, 다르면 보임·되돌리면 사라짐(한 글자 더함·지움·바꿈, 키 하나), 되돌려도 오류·칩은 다른 값을 적었을 때와 같음, 알림 줄 없음, Tab 순서, 대소문자·띄어쓰기만 = 보임·변경권 씀, 21자, 빈 칸 세 가지, 오류 `aria-describedby`. 닉네임 시트(모달·새 닉네임·한 줄·30일 없음, 칸 값 그대로 보냄, 포커스, 닫기 다섯 길, 두 번 눌러도 하나, 보내는 중 꺼짐). 성공(머묾·잠김·토스트, 응답 값, `GET /me/profile` 다시, 얼굴 잠김이면 더보기, 다시 받기를 기다리지 않음). 겹침·제안 칩·띄어쓰기 겹침·남이 잡아 둔 이름·칩 없는 네 경우·고른 제안이 그 사이 잡힘, 막는 이름, 저장 뒤 막힌 이름, 다른 기기(영역 잠김 / 더보기, 겹침보다 먼저), `profile_required`, `401`, 503·끊김·20초 → 토스트 + 다시 시도(시트를 다시 거침), 결과 모름 뒤 다시 보냄 |
| `nickname-same.e2e.ts` | #551 Q12-542a B(PM 12-17, flows 12-more "버튼 보임과 빈 칸" 커밋 4829377): 칸 값을 정리 1–4(NFKC, Zs → U+0020, 앞뒤 U+0020 지움, 연속 U+0020 하나)로 정리해 지금 닉네임과 글자까지 비교. 경계값 표 "털실"·"Gini"·"지 니" 그대로, 반례 U+00A0·U+2003(Zs, 지워져 버튼 없음)과 탭 U+0009·U+200B(정리가 지우지 않아 버튼 있음, `trim()` 비교를 잡는다), 키로 띄어쓰기 하나, 빈 칸·띄어쓰기만은 보임, fast-check 표본 25개 + 경계 5개 |
| `branches.e2e.ts` | 화면 열기 분기표: 바로 엶 3가지 조합 = 화면, 고칠 것 없음·짓기 전 = 더보기(문장 없음, 바꿔 넣기), 로그인 전 = `/`, 두 기기(남은 링크), 프로필 실패(503·끊김 → 더보기 + 토스트 + 다시 시도, 자동 재시도 없음). 얼굴 영역 분기표: `icon_taken`, `icon_change_unavailable`(영역 잠김·닉네임 칸 그대로 / 더보기), 다른 기기 닉네임 바꿈에도 얼굴 변경권 따로, 처음 후보 실패·빈 후보, "다른 얼굴" 뒤 실패·429, 바꾸기 503·끊김·20초, 다시 시도, 결과 모름, `invalid_icon`, `profile_required`, `401` |
| `everywhere.e2e.ts` | 완료 기준: 얼굴을 바꾸면 마당·읽기 시트·[함께한 사람]이 새 얼굴, 닉네임을 바꾸면 새 이름(예전 이름 없음), 둘 다 바꾸고 새로고침 |

## 가짜 API로 frontend-dev가 만들어야 할 것 (MSW·데모)

인수 테스트는 page.route 가짜를 쓰지만, 데모 빌드·MSW 모의 API(`web/src/lib/api/mock` 등)는 같은 계약 모양이어야 화면을 손으로 볼 수 있다:

1. `GET /me/profile`: `{nickname, icon, nickname_changeable, icon_changeable}`. `nickname_changeable_at`은 없앤다.
2. 닉네임 변경권 장수(기본 1)를 모의 상태로 둔다. `PUT /me/nickname`: 검사 순서 `profile_required` → `invalid_body` → `invalid_nickname` → 지금과 글자까지 같으면 `200`(바뀌는 것 없음) → 변경권 0이면 `409 nickname_change_unavailable` → `409 nickname_taken` → `200 {nickname, nickname_changeable}`(변경권 1 줄임). 30일 잠김·되돌리기 분기는 지운다.
3. 얼굴 변경권 장수(기본 1)와 `PUT /me/icon`(검사 순서 1–6, `200 {icon, icon_changeable}`).
4. 변경권 0인 계정을 고를 수 있게: 얼굴만 0, 닉네임만 0, 둘 다 0(더보기에 링크가 없어야 한다).
5. `POST /me/icon-candidates`는 프로필 수정의 "얼굴 바꾸기"를 누를 때만 불린다.

## CI·경로 (PM·frontend-dev 몫, 이 폴더 밖)

- `.github/workflows/ci.yml`과 `web/tests/rules/ci-steps.test.ts`: `face-change` 목록에 `nickname`을 더한다(`branches everywhere nickname profile screen`). `nickname-change` 목록(아홉 파일)은 파일이 없어졌으니 지운다.
- 라우트 id: `/more/profile`. `/more/face`·`/more/nickname`은 두지 않는다(`flow-01c/routes.test.ts`가 그렇게 본다). 옛 주소를 넘겨주기로 남기려면 `+page.svelte` 없이(`+page.ts`의 redirect 등) 두거나 PM이 이 목록을 다시 고친다. 서버 `WEB_ROUTES`도 같은 목록이어야 한다.

## #644 프로필 수정 C1(2026-12-21, test-designer)

명세: flows 12 "프로필 수정 C1 (12-21 #644)", 화면 순서 2–6, 분기표 (얼굴 영역), 스크린리더 "얼굴 시트"(f74c819, PR #655). ❓Q12-644a 기본값 A(변경권 글만), ❓Q12-644b 기본값 A(한 시트 두 단계). 얼굴 배지는 "바꾸기" 아이콘 배지(C-644a 풀림) — 버튼 모양은 위 표 그대로다.

바뀐 공개 이름(위 표보다 앞선다):

| 요소 | 셀렉터 | 근거 |
|---|---|---|
| 얼굴 시트 | `dialog` 하나, `aria-modal="true"`. 얼굴 단추를 누르면 열린다. 주소 그대로. 첫 화면(닉네임 칸)은 시트 뒤에 남는다. 접근 이름 = 지금 단계 제목 | flows 화면 순서 3, 스크린리더 |
| 고르기 단계 | 제목 `heading` 정확히 "얼굴 고르기"(열면 포커스), 새 얼굴 `img` "새 얼굴: …", `button` "다른 얼굴"·"이 얼굴로 바꾸기"·"닫기". "그만두기" 없음. 닫기·Esc·바깥·브라우저 뒤로 = 시트가 닫히고 보내지 않음, 초점은 얼굴 단추. 다시 열면 받은 후보 첫째부터(다시 부르지 않음) | 화면 순서 3 |
| 확인 단계 | 같은 `dialog`(하나). 제목 정확히 "얼굴을 바꿀까요?"(바뀌면 포커스), 한 줄 "한 번만 바꿀 수 있어서, 바꾸면 되돌릴 수 없어요.", `img` "지금 얼굴: …"·"새 얼굴: …"/"바꿀 얼굴: …", `button` "바꾸기"·"다시 고르기"·"닫기". "취소" 없음. 고르기 단계 단추 없음. "다시 고르기" = 고르기 단계, 보던 새 얼굴 그대로. 닫기·Esc·바깥·뒤로 = 시트 전체가 닫힌다(고르기로 가지 않는다) | 화면 순서 3·5 |
| 보내는 중 | "다시 고르기"·"닫기" 꺼짐 | 화면 순서 5 |
| `200` 뒤 | 시트 닫힘, 영역 잠김, 초점은 화면 제목 | 화면 순서 6 |
| `409 icon_taken`·`400 invalid_icon` | 시트가 고르기 단계로 돌아가 새 후보(`candidate(1, 0)`) | 분기표 |
| `503`·끊김·20초 | 시트가 확인 단계에 남는다(같은 새 얼굴), 토스트 "얼굴을 바꾸지 못했어요", 자동 재시도 없음, "바꾸기"를 다시 누르면 다시 보낸다 | 분기표 |

바꾼 기존 테스트(acceptance-change):
- `helpers.ts`: `startFaceChoosing`은 시트 고르기 단계까지, `toFaceSheet`는 같은 시트가 확인 단계로 바뀔 때까지 기다린다. `stopFaceButton` → `oldStopFaceButton`(없음 확인용). 새 손잡이 `pickTitle`·`confirmTitle`·`backToPickButton`·`sheetNewFace`, 문구 `COPY.pickTitle`·`COPY.backToPick`.
- `screen.e2e.ts`: describe "face area choosing" → "face sheet pick step", "face confirm sheet" → "face sheet confirm step"으로 다시 씀. 지운 것: `face_button_asks_for_candidates_then_and_shows_the_first_new_face`(고르는 동안 얼굴 버튼 없음 → 시트 뒤에 남음), `stop_returns_the_face_area_to_view_and_sends_nothing`, `reload_while_choosing_returns_the_face_area_to_view`, `change_button_opens_a_modal_sheet_with_title_line_and_buttons_and_sends_nothing`(취소 → 다시 고르기), `sheet_shows_the_current_face_and_the_face_to_change_to`·`sheet_title_gets_the_focus`(이름만 바꿈), `face_sheet_{cancel,close_x,escape,outside,browser_back}_closes_only_the_sheet_keeps_the_new_face_…`(이제 시트 전체가 닫히고 새 얼굴을 보이지 않는다), `nickname_then_face_keeps_the_new_face_being_shown_and_ends_on_more`(시트가 모달이라 새 얼굴을 연 채 닉네임을 쓸 수 없다). `back_returns_to_more_…`는 시트를 닫은 뒤 ←. 성공 뒤 초점은 화면 제목. 보내는 중 테스트는 "취소" 대신 "다시 고르기".
- `branches.e2e.ts`: `icon_taken_closes_the_sheet_…` → `icon_taken_returns_the_face_sheet_to_the_pick_step_…`, `face_change_{503,cut}_closes_the_sheet_…` → `…_keeps_the_sheet_on_the_confirm_step_…`, `retry_after_a_failed_face_change_opens_the_sheet_again_before_sending` → `after_a_failed_face_change_pressing_change_again_in_the_sheet_sends_again`, 결과 모름 다시 보내기는 확인 단계의 "바꾸기", 20초는 확인 단계에 남음, `invalid_icon_…` → 고르기 단계로.

모호한 점(#644):
1. "얼굴 고르기"·"다시 고르기"는 flows의 "류" 글이다(content-writer 문구 전). 문구가 정해지면 `helpers.ts` `COPY.pickTitle`·`COPY.backToPick`만 고친다.
2. 확인 단계 한 줄: flows는 "한 번만 바꿀 수 있어요. 바꾸면 다시 바꿀 수 없어요." 류라 적었지만, face-change-copy.md 4-1은 그 문장을 고르지 않은 안으로 두고 "한 번만 바꿀 수 있어서, 바꾸면 되돌릴 수 없어요."를 골랐다. 문구 문서를 따랐다.
3. `503`·끊김 토스트의 "다시 시도하기" 버튼: 앞 판은 "토스트 + 다시 시도"였고 C1 줄은 "토스트(끊김 27, 그 밖 28)"만 적는다. 문장 "얼굴을 바꾸지 못했어요"(copy 5절)만 보고 버튼 유무는 보지 않는다. 끊김 27·그 밖 28이 토스트 문장을 둘로 나누라는 뜻인지도 정하지 않았다.
4. 화면 순서 6-4 "다른 영역의 … 보던 새 얼굴은 그대로 둔다"는 C1에서 시트를 연 채 닉네임을 바꿀 수 없어 생기지 않는다. 시트를 닫으면 새 얼굴을 버리고, 다시 열면 받은 후보 첫째부터다(화면 순서 3). 시험은 후자만 본다.
5. 고르기 단계 제목의 첫 포커스: flows는 "단계가 바뀌면 초점이 새 제목"과 확인 시트 줄의 "시트를 열면 제목에 포커스"만 적는다. 시트를 처음 열 때도 제목 포커스로 봤다(시트 공통 규칙).
