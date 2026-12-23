> 독자: frontend-dev. 상태: 점검표(#691 조각 A, 0.11.0). 2026-12-23 designer. 규칙의 원본은 `docs/design/system.md` 3·4·5-1·6·6-0절이다. 이 문서는 규칙을 새로 정하지 않는다. 앱 코드(`web/src`)를 읽기만 했고 실행하지 않았다. 고치지 않았다.

참고: Apple HIG(같은 선택지는 같은 크기), Material Bottom sheets(시트 높이는 내용이 정함). 원리만 가져왔다. 근거 시안은 `rules.md`, `sheet-height.md`.

# 0.11.0 규칙 점검표

## 0. 먼저 고칠 한 곳 (토큰·공용)

이 둘을 먼저 고치면 아래 표의 `var(--shadow)` 줄이 같이 바뀐다. 줄마다 `box-shadow`를 따로 쓰지 않는다.

| # | 어디 | 지금 | 규칙 |
|---|---|---|---|
| T1 | `web/src/lib/ui/tokens.css:35-36` | `--shadow: 0 4px 0`, `--shadow-press: 0 1px 0` | `--shadow: 0 2px 0 var(--ink)`, `--shadow-press: none`(3절 토큰). `design/current/a4-base.css`와 `tokens-match` 검사를 같이 맞춘다 |
| T2 | `web/src/lib/ui/global.css:21-28` | 테마 면 눌림 `--btn-press-y: 3px` | 두 면 모두 2px(3절 토큰) |
| T3 | `web/src/lib/ui/tokens.css:77` `--btn-h: 56px` | 시트·창 안 단추도 이 값을 씀(아래 B 표) | 화면 아래 고정 52, 시트·창 안 48, 줄 안 48(5-1). 한 값으로 둘을 못 덮는다. `--btn-h`는 52로, 시트·창 안은 48을 따로 쓴다 |
| T4 | `web/src/lib/ui/button.css:11-21` `button.btn.line` | `min-height: 52px` | 보조는 48(시트·창 안), 화면 아래 고정이면 52. 시트 안에서 48이 되게 `.sheet` 안 규칙을 한 곳에 둔다 |

## A. 그림자 (3절)

규칙: 단계는 없음 / `--shadow` 2px 둘뿐. 없음 = 종이·시트 위 모든 버튼, 모든 카드, 입력칸, 칩·세그먼트, 프로필 얼굴·배지, 넘기기 둥근 버튼, 도구 알약. 2px = 떠 있는 것(⋯ 메뉴, 확인창, 달력·시각 팝오버, 토스트, 말풍선, 넘겨보기 종이 한 장)과 장면·테마 바탕 위 강조 버튼 하나. 눌림은 2px 내려앉고 그림자 0.

### A-1. 강조 버튼에 그림자가 있는 곳 (종이 위는 없음)

| # | 파일:행 | 지금 | 고칠 것 |
|---|---|---|---|
| A1 | `features/azit/BubbleSheet.svelte:515` `.save` | `var(--shadow)` | 없음(시트 안, system.md에 적힘) |
| A2 | `features/season/LinkError.svelte:66` `.btn` | `var(--shadow)` | 면이 종이면 없음, 장면이면 `.btn.primary`로 바꿔 공용 규칙을 쓴다(system.md에 적힘) |
| A3 | `features/season/SeasonTab.svelte:155` `.primary` | `var(--shadow)` | 면 확인: 종이 위면 없음. 공용 `.btn.primary`를 쓰면 줄을 지운다 |

### A-2. 카드·타일·얼굴에 그림자가 있는 곳 (모든 카드 없음)

| # | 파일:행 | 지금 | 고칠 것 |
|---|---|---|---|
| A4 | `features/azit/MyAzit.svelte:455-459` `.card.main` (+ :active 눌림) | `--shadow`, 눌림 `translateY(3px)` | 그림자 없음. 눌림 2px |
| A5 | `features/azit/AzitRoom.svelte:284` `.card` | `--shadow` | 없음 |
| A6 | `features/season/SeasonTab.svelte:192` `.card` | `--shadow` | 없음 |
| A7 | `features/season/WhoCards.svelte:48,58-59` `.card` | `--shadow`, 고른 것은 `--shadow-press` + 3px 내림 | 없음. 고른 것은 `--cta-soft` 면 + 700 글자(칩·세그먼트 규칙) |
| A8 | `features/season/CreateSeason.svelte:637,647-648` `.tset` | 위와 같음 | 위와 같음 |
| A9 | `features/account/MoreScreen.svelte:286` `.card` | `--shadow` | 없음 |
| A10 | `features/account/DeleteAccount.svelte:473` `.card` | `--shadow` | 없음 |
| A11 | `features/auth/Landing.svelte:130` `.post` | `--shadow` | 없음(엽서 카드, 카드 규칙) |
| A12 | `features/season/ManageSeason.svelte:952` `.qcard` | `0 3px 0` | 없음 |
| A13 | `features/season/CreateSeason.svelte:745` `.qbtn` | `0 3px 0` | 없음(이 이름은 단추 모양 카드) |
| A14 | `features/answer/ReadSheet.svelte:618` `.rqcard` | `0 3px 0` | 없음 |
| A15 | `features/account/MoreScreen.svelte:338,354` `.bigav` | `--shadow`, 눌림 `--shadow-press` + 3px | 프로필 얼굴은 없음(3절 "프로필 얼굴·배지") |
| A16 | `features/account/ProfileEdit.svelte:688-689,705` `.bigav` | 위와 같음 | 없음 |
| A17 | `features/account/MoreScreen.svelte:373`, `ProfileEdit.svelte:721` `.badge` | `0 2px 0` | 없음 |

### A-3. 칩·세그먼트·입력칸·둥근 버튼에 그림자가 있는 곳

| # | 파일:행 | 지금 | 고칠 것 |
|---|---|---|---|
| A18 | `features/answer/QuestionSheet.svelte:224,309`, `ReadSheet.svelte:413,519` `.tabs button.on`, `.chip` | `--shadow-press`(T1 뒤에는 none이 되어 같이 풀림) | 없음. 고른 것은 면 + 700 글자 |
| A19 | `features/season/ZonePicker.svelte:57` | `--shadow-press` | 없음(T1로 풀림) |
| A20 | `features/azit/SpeechBubble.svelte:300` `.bubble` | `--shadow-press` | 말풍선은 떠 있는 것이라 `--shadow` 2px. 눌림 모양이면 따로 확인 |
| A21 | `ui/BoxedInput.svelte:211` `.box` | `0 3px 0` | 입력칸은 없음(인증번호 칸 포함) |
| A22 | `features/season/ReorderList.svelte:323` `.etext` | `0 3px 0` | 입력칸이라 없음 |
| A23 | `features/answer/AnswerFlip.svelte:588`, `AnswerPage.svelte:316` `.rbtn` | `0 3px 0` | 넘기기 둥근 버튼은 없음 |

### A-4. 떠 있는 것이지만 값이 2px이 아닌 곳 (3px, 5px을 2px로)

| # | 파일:행 | 지금 | 고칠 것 |
|---|---|---|---|
| A24 | `ui/Toast.svelte:47`, `ui/ActionToast.svelte:114`, `season/CodeEntry.svelte:166` `.toast` | `0 3px 0` | `var(--shadow)` |
| A25 | `season/CalendarPopover.svelte:163`, `season/TimeListPopover.svelte:121` `.pop` | `0 3px 0` | `var(--shadow)` |
| A26 | `yard/Yard.svelte:336`, `yard/RevealedYard.svelte:586`, `yard/Tour.svelte:166`, `season/SeasonTab.svelte:312` `.bubble`/`.tbub` | `0 3px 0` | `var(--shadow)` |
| A27 | `answer/AnswerFlip.svelte:456`, `AnswerPage.svelte:234` `.leaf` | `0 5px 0` | `var(--shadow)`(넘겨보기 종이 한 장은 떠 있는 것, 가장 굵은 값이라 먼저 눈에 띈다) |
| A28 | `ui/ConfirmWindow.svelte:122` `.cw` | `var(--shadow)` | T1 뒤 2px. 그대로 둔다 |

### A-5. 목록에 없는 그림자 (결정 필요)

| # | 파일:행 | 지금 | 제안 |
|---|---|---|---|
| A29 | `season/OwnerHead.svelte:148`, `yard/RevealedYard.svelte:541` `.ntag`, `yard/RevealedYard.svelte:472` `.sign`, `yard/RevealStage.svelte:594` `.ask` | `0 3px 0` | 작은 표(칩, "나" 표)는 없음 쪽. `.ask`는 장면 위 강조면 2px |
| A30 | `azit/SeasonHead.svelte:88` `.bar.scrolled` | `0 2px 0 var(--ink)` | 머리 띠 아래 선. 떠 있는 것 목록에 없다. 선(`--hair` 1px 또는 2px 먹선)으로 바꾸거나 목록에 더할지 designer 판단 요청 |
| 면제 | `OrnamentBall`, `RevealedYard .ball`, `RevealStage .light`, `Yard .sparkle`, 끌 때 `BubbleSheet:420`, `ReorderList:361`(`0 8px 0`), `BoxedInput:215`(포커스 고리) | | 그림·장식·끄는 동안·포커스 고리라 단계에 안 센다 |

### A-6. 눌림 (2px 내려앉음)

| # | 파일:행 | 지금 | 고칠 것 |
|---|---|---|---|
| A31 | `features/azit/MyAzit.svelte:458,554` | `translateY(3px)` | 2px (`--btn-press-y`) |
| A32 | `features/season/WhoCards.svelte:58`, `CreateSeason.svelte:647`, `MoreScreen.svelte:337`, `ProfileEdit.svelte:688` | `translateY(3px)` | 2px |
| A33 | `ui/global.css:23` | 위 T2 | |
| A34 | 직접 쓴 `:active` 눌림이 없는 단추 | 확인 | 아래 "화면별 확인"에서 누름이 보이는지 눌러 본다. 공용 `.btn.primary`·`.btn.line`은 `button.css`(`.btn.primary`만 있음, `.btn.line`의 눌림은 없음)를 쓴다. `.btn.line:active` 2px 내림을 더한다 |

참고: `translateY(4px)`가 있는 `appear` 키프레임(Tour, 팝오버)은 나타나는 움직임이라 대상이 아니다.

## B. 단추 크기 (5-1)

규칙: 누르는 영역 모두 48 이상. 화면 아래 고정 강조 52, 시트·창 안 단추 쌍은 48 + 48, 줄 안 48, 알약(보이는 36, 누르는 48).

| # | 파일:행 | 지금 | 고칠 것 |
|---|---|---|---|
| B1 | 시트 안 `.btn` 56: `answer/ReplaceSheet.svelte:76`, `PrivateSheet.svelte:62`, `DeleteTempSheet.svelte:53`, `DiscardSheet.svelte:55`, `CommentDeleteSheet.svelte:52`, `season/InviteSheet.svelte:113`, `season/ManageSeason.svelte:995`(시트 8곳), `season/QuestionEditSheet.svelte:205`, `account/MoreScreen.svelte:459`(로그아웃 시트), `account/ProfileEdit.svelte:771`(시트 2곳), `account/KakaoDeleteConfirm.svelte:66`, `season/CreateSeason.svelte:865`(시트 3곳) | `min-height: var(--btn-h)` = 56 | 48. 주·보조 둘이 같은 높이(T3) |
| B2 | `auth/LoginSheet.svelte:687,678` `.btn`, `.otprow .btn` | 56 | 입력 단계(전체 화면)의 주 버튼은 화면 아래 고정이라 52. 인증번호 줄 안 단추는 48 |
| B3 | `ui/ConfirmWindow.svelte:148` `.btn` | 52 | 창 안 쌍은 48 + 48 |
| B4 | `azit/BubbleSheet.svelte:508` `.save`, `:484` `.add` | 52 | `.save`는 시트 안 하단 고정 강조라 52 이하면 규칙 안. 모양이 56이 아닌 것은 맞다. 그림자만 A1로 고친다. `.add`는 줄 안이면 48 |
| B5 | `account/DeleteAccount.svelte:418` `.surface-theme .btn.line` | 52 | 화면 아래 고정이면 52(규칙 안). 시트·창 안이 아닌지 확인 |
| B6 | 화면 아래 고정 강조가 56: `auth/Landing.svelte:137`, `season/LinkError.svelte:59`, `season/CodeEntry.svelte:129`, `ui/Offline.svelte:45`, `answer/AnswerFlip.svelte:559`, `azit/ArrivalScene.svelte:153`, `answer/RevealEnd.svelte:79`, `answer/ReadSheet.svelte:802` `.btn.login`, `account/DeleteAccount.svelte:507` | 56(`--btn-h`) | 52(T3). 규칙은 "화면 아래 고정 52(전 56)" |
| B7 | `answer/AnswerListCard.svelte:130`, `azit/AzitRoom.svelte:338` `.go` | 48 | 규칙 안 |
| B8 | `button.css:15` `button.btn.line` 기본 52 | 52 | 시트·창 안이면 48(T4) |

## C. 시트 높이 (6절)

규칙: 기본은 내용 높이(`size="fit"`, 최대 = 화면 높이 − 56). 예외만 지금 높이(전체 화면)나 `tall`(85%): 단계가 바뀌는 시트(로그인 입력 단계), 키보드가 올라오는 시트, 길이가 달라지는 목록 시트. 예외는 `Sheet`를 쓰는 곳에 주석으로 이유를 남긴다.

`Sheet`는 `size` 없이 쓰면 위끝 `max(56px, 100dvh − 620px)` 고정 620이다(`ui/sheet/Sheet.svelte:84,290`). 아래는 `size`를 안 준 곳이다.

| # | 파일:행 | 내용 | 판단 |
|---|---|---|---|
| C1 | `season/ManageSeason.svelte:743`(질문 지우기), `752`(마지막 질문), `760`(닫기), `769`(지우기) | 단추 둘 + 설명 | `fit` |
| C2 | `season/ManageSeason.svelte:643`(이름), `650`(공개일), `667`(전환), `697`(누가) | 입력·선택. 키보드가 올라올 수 있는 것은 예외 | 이름·공개일은 키보드·달력이라 예외 후보, 전환·누가는 `fit` |
| C3 | `season/CreateSeason.svelte:558`(실패), `565`(한도), `571`(그만둘까요) | 안내 + 단추 | `fit` |
| C4 | `season/InviteSheet.svelte:45` | 링크·코드·단추 | `fit` |
| C5 | `season/QuestionEditSheet.svelte:110` | 입력(키보드) | 예외 후보 |
| C6 | `account/MoreScreen.svelte:245` 로그아웃 확인 | 단추 둘 | `fit` |
| C7 | `account/ProfileEdit.svelte:555`(얼굴), `616`(닉네임) | 얼굴 고르기 목록, 입력(키보드) | 둘 다 예외 후보. 얼굴 확인 단계가 단추 둘이면 `fit` |
| C8 | `answer/CommentDeleteSheet.svelte:15` | 단추 둘 | `fit` |
| C9 | `azit/BubbleSheet.svelte:263`(`tall`) | 줄이 늘고 줄어드는 목록 | 예외로 둠 |
| C10 | `answer/QuestionSheet.svelte:122`, `ReadSheet.svelte:266`(`sizable`) | 목록, 크게 보기 | 예외로 둠 |
| C11 | `auth/LoginSheet.svelte:502` | intro `fit`, 입력 단계 `full` | 규칙 안(6절 C-691a) |
| OK | `DeleteTempSheet`, `PrivateSheet`, `DiscardSheet`, `ReplaceSheet` | `size="fit"` | 규칙 안(단추 높이 B1만 고친다) |

## D. ⋯ 메뉴 (6-0)

`features/diary/AnswerMenu.svelte`: 폭 내용 맞춤(`.dm-fit`: 최소 128, 최대 `min(240, 100vw − 40)`), 줄 48, 줄 사이 `--hair`, 위험 글자 `--err`, 그림자 `--shadow` 2px(T1 뒤). 확인할 것:

| # | 확인 | 지금 |
|---|---|---|
| D1 | 답 화면 메뉴가 `dm-fit`을 쓴다 | 규칙 정의 있음(`:362-367`). 호출처가 `dm-fit`을 붙이는지 눌러서 본다 |
| D2 | 다이어리 등 다른 ⋯ 메뉴가 기본 폭 232 고정이다(`:349`) | 6-0은 "답 화면은 내용 맞춤, 다른 메뉴는 각자". 폭이 화면을 꽉 채우지 않으면 규칙 안 |
| D3 | 줄 `padding 0 12`(기본)과 `0 14`(`dm-fit`) | 6-0은 좌우 14. 기본도 14로 맞춘다 |
| D4 | 상자 모서리 `--r`, 안쪽 4, 테두리 2px | 규칙 안 |

## E. 화면별 확인 항목

화면을 390 폭과 1280(가운데 한 칸)에서 열고, 각 줄에 답한다. 모두 "예"여야 한다.

| 화면 | 확인 |
|---|---|
| 웹 첫 주소 `/`(Landing) | 번호 로그인 단추 52, 카카오 52, 엽서 카드(`.post`)에 그림자 없음(A11), 눌러서 2px 내려앉음 |
| 마당 `/i/[code]` | 내 답 칩 그림자 없음(A18), 글쓰기 시트(`QuestionSheet`) 칩·탭 평평, 남기기 알약 보이는 36·누르는 48, 넘기기 둥근 버튼 그림자 없음(A23), 넘겨보기 종이 한 장 그림자 2px(A27) |
| 로그인 시트 | intro는 내용 높이, 입력 단계는 전체 화면(C11), 단추 높이 52·줄 안 48(B2), 입력칸 그림자 없음(A21) |
| 시트 전부 | 시트 안 단추 쌍 48 + 48(B1), 확인 시트는 내용 높이(C), 위끝이 머리 아래 56px를 넘지 않음 |
| 시즌 탭·시즌 만들기·시즌 관리 | 카드 평평(A6·A8·A12·A13), 질문 카드 평평, 시트 높이(C1~C4), 단추 48(B1), 순서 바꾸기 끄는 줄만 `0 8px 0`(면제) |
| 아지트·말풍선 편집 | `.card` 평평(A4·A5), 저장 알약에 그림자 없음(A1), 눌림 2px(A31) |
| 더보기·프로필 수정 | 카드·얼굴·배지 평평(A9·A15~A17), 얼굴 눌림도 평평, 로그아웃 시트 `fit`(C6) |
| 계정 삭제 | 카드 평평(A10), 보조 버튼 52(화면 아래 고정이면 규칙 안, B5) |
| 다이어리·답 화면 | ⋯ 메뉴 내용 맞춤(D), 머리 알약 36/48, 임시 저장 칸 카드 그림자 없음 |
| 토스트·팝오버·말풍선 | 모두 `--shadow` 2px(A24~A26), 둘러보기 말풍선 안 단추 높이 32/48(5-1 말풍선 절) |

## 세는 법

어기는 곳은 줄 번호 기준 묶음이다. 토큰 4(T1~T4), 그림자 표 A1~A30(떠 있는 것 값 맞춤 A24~A28 포함), 눌림 A31~A34, 단추 크기 B1~B8(B4·B5·B7·B8은 확인 또는 규칙 안), 시트 높이 C1~C8(C9~C11은 예외 또는 규칙 안), ⋯ 메뉴 D3. 파일 수로는 약 40개다.

## PM 판단 (12-23, 위 "남은 판단"을 닫음)

- A30: 머리 띠 그림자는 "떠 있는 것" 목록에 더한다(값이 이미 2px). 고칠 것 없음. system.md 3절에 적음.
- C2·C5·C7: 키보드가 올라오는 시트(이름·공개일 입력, 질문 편집, 닉네임, 얼굴 고르기)는 시트 높이 예외, 지금 높이로 확정. system.md 6절에 한 줄 더함. 이 시트들은 `fit`으로 바꾸지 않는다. 얼굴 확인 단계가 단추 둘뿐이면 `fit` 후보로 남기되 이번 0.11.0에서는 바꾸지 않는다.
- B6: "화면 아래 고정 강조 52"는 면과 상관없이 장면·테마 면 주 단추에도 쓴다. 근거: `rules.md` 값 표 92행이 면을 나누지 않고 "화면 아래 강조(큰) 56 → 52"로 적었고 27행이 "큰 강조는 52로만 낮춘다"고 했다. 면이 정하는 것은 그림자뿐이다.
- A3: `SeasonTab`의 `<main class="tab surface-theme">`(59행)라 `.primary`는 테마 면이다. 그림자 2px이 규칙대로다. 줄 155의 `var(--shadow)` 고정값은 T1 뒤 2px이 되고, 눌림이 되도록 공용 `.btn.primary`를 쓰면 더 좋다(고정값 대신 `--btn-shadow`). 코드의 면 클래스로 확정해 앱은 띄우지 않았다.
- B5: `DeleteAccount`는 `code` 단계만 `surface-theme`(302행)이고 그 단계의 `.btn.line` 52(418행)는 화면 아래 고정 보조라 규칙 안이다. 나머지 단계는 종이 면이고 `--btn-h` 56이라 B6처럼 52로 낮춘다.
