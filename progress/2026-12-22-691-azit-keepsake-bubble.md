# 2026-12-22 — 아지트 안내 말풍선 한 번 재생·쓰기 안내 숨김·기념품 엽서 (#691 조각 D, frontend-dev)

- **한 일**:
  - 안내 말풍선 한 번 재생(`SpeechBubble`, `tone` guide): 나타날 때 0초. 흔들림은 CSS `animation-iteration-count: 2`(끝은 `animationend`), 글은 4초 뒤 한 번 바뀌어 마지막 글에 선다. 움직임 줄이기가 켜진 적이 있으면 재생하지 않고 꺼져도 다시 하지 않는다(`skipped`). 타이머는 명세의 4초 하나뿐이고 화면을 떠나면 정리된다. 
  - 쓰기 안내 숨김: `bubble-hint.ts`(기기 키 `seen:azit-bubble-hint`, 있는지는 `keys('seen:')`). `MyAzit.closeSheet`가 저장된 목록이 빈 채 닫히면 그 화면에서 바로 숨기고 키를 적는다(적기 실패해도 이 화면은 숨김). `clearSceneKeys`가 로그아웃·계정 삭제 때 지운다. 401 닫힘은 `closeSheet`를 거치지 않아 키를 적지 않는다.
  - 멈춤 단추: 내 말풍선 여럿(`bubbles.length > 1`) × 움직임 줄이기 꺼짐일 때만. 두 단추는 도구 알약(바깥 48, 안쪽 `.pill` 36, 그림자 없음).
  - 기념품 카드: 받은 것은 `<button>` 하나("{이름}, 방에서 보기"), 알림 줄(`role=status`)은 단추 밖 형제로 카드 빈 줄 자리에 겹쳐 2초. 방 안 반짝은 `Room`의 `pulse`(0.8초, 누를 때마다 `{#key}`로 다시). 곧 올 것은 `div`.
  - 엽서 이름 줄·우표: 이름 표와 우표 색 공식은 `keepsake-names.ts` 한 곳. `Stamp.svelte`(점선 틀 + 면 + 그림 + 소인). 토큰 `--postage-N-face/-art`·`--postmark`를 `tokens.css`와 `design/current/a4-base.css`에 같이 넣었다. 도착 장면은 엽서 한 장(`ArrivalScene`).
  - 문서: `frontend.md`, `web-client.md` `/azit` 줄.
- **결정**: 케이크 기본 이름은 "{해} 기념품"(PM 판단). 카드 높이는 64(우표 칸 52×56)로 맞췄다: 360×740에서 두 번째 카드를 눌러도 목록이 스크롤되지 않아야 "카드 위치 그대로" 시험이 선다(시안은 72–80이었다). 같은 카드를 다시 눌러도 반짝이 다시 하도록 `{#key}`로 그림 묶음을 새로 만든다. 안내 말풍선은 `tone` guide면 늘 한 번 재생이라 `once` 속성을 따로 두지 않았다.
- **남은 일**: 반짝의 별·빛 모양은 designer 값이 아직 없어 임시다(`Room.svelte` `.pop`·`.spark`). 문구 "방 안에 놓여 있어요"·"{이름}, 방에서 보기"는 임시(content-writer). `docs/content/azit-tab-copy.md` 51줄의 옛 이름 서술은 content-writer 몫. 이름 표를 서버로 옮기는 #697.
- **막힌 것**: 없음.
- **다음 시작점**: `web/src/lib/features/azit/MyAzit.svelte`(카드·숨김), `SpeechBubble.svelte`(한 번 재생), `keepsake-names.ts`(이름 표).

## QA (qa-reviewer, 2026-12-22, HEAD 2f653100)

- **판정: 반려** (고칠 것 1, 2. 나머지는 권고)
- 실행: `git diff 77ee406c -- web/tests/acceptance/` 빈 출력. lint 0, check 0 오류, vitest 1215 통과, acceptance vitest 231 통과. e2e azit-691 chromium-390·chromium-360·webkit-390 308 통과·1 건너뜀(WebKit Tab). 바뀐 기존 폴더(azit-bubble·azit-tab·azit-visit·azit-layout·diary) chromium-390 819 통과·7 건너뜀.
- 고칠 것 1(`SpeechBubble.svelte` `fontsReady`): 말풍선이 `document.fonts.ready` 뒤에만 보이는데 4초 타이머와 흔들림은 마운트 때 시작한다. 글꼴 요청을 늦춘 실험(scratch, chromium·webkit 390): 2.5초 늦춤이면 6.5초에 처음 보이고 이미 쓰기 안내다(기념품 안내·흔들림을 못 봄). 6초 늦춤이면 12초 동안 말풍선이 없다. 명세 "0초 = 안내 말풍선이 나타난 때", "안 보이는 동안 시간을 쓰지 않는다"(flows 11 "안내 말풍선의 한 번 재생")를 어긴다. 보이기를 글꼴에 묶지 않는다(자리는 `bind:clientWidth`로 이미 다시 잰다). 시험이 글꼴 바뀜 때문에 흔들리면 test-designer가 시험에서 `document.fonts.ready`를 기다린다(`azit-bubble/buttons.e2e.ts` 67줄처럼).
- 고칠 것 2(`MyAzit.svelte` `.card`): system.md 7-1 "카드는 `--paper` 바탕 + 가는 줄 + 2px `--ink` 테두리"의 가는 줄 바탕(시안 `.vb.card` 1px `rgba(27,43,102,.12)` 22px 간격)이 없다.
- 사실: 카드 높이 64(시안 72, 우표 52×56·시안 60×68). flows는 "64 이상"이라 명세 위반은 아니다. 72로 바꾸면 chromium-360 `the_notice_line_does_not_change_the_card_height_or_move_other_cards`만 10px 차로 실패한다. 원인은 시험이 `before`를 잰 뒤 `click()`이 카드를 스크롤해 넣는 것이다(test-designer: 재기 전에 `scrollIntoViewIfNeeded`). 시험을 고친 뒤 시안 값으로 돌릴지는 designer.
- 타이머: 4초 `setInterval`(안내는 마지막 글에서 효과가 끝남)과 알림 줄 2초 `setTimeout` 둘뿐, 둘 다 `$effect` 정리에서 지운다. 짐작 타이머 없음. 흔들림 끝(`animationend`)은 `iteration-count: 2`가 이미 제자리에 세우므로 이벤트가 안 와도(가려짐·취소) 모양이 같다. 움직임 줄이기는 `skipped`가 클래스를 뗀다.
- 뮤테이션(수동 9): 죽음 7(우표 색 음수 감기, 알림 2초→3초, 로그아웃 숨김 키 안 지움, 안내 한 번 멈춤 뺌, 바로 숨김 뺌, 흔들림 2→3번). 살아남음 2: `spokenKeepsakeName` 해 붙이기 가지, `postageIndex` 색 칸 상한(12 이상). 둘 다 지금 이름 표로는 닿지 않는다(권고: 단위 테스트에 해 없는 이름·범위 밖 색 칸).
- 권고: 로드 다시 하기(`load()`, 예 409 nickname_required 뒤) 때 `pulse`가 남아 반짝이 한 번 더 난다(`load()`에서 `pulse`·`notice` 비우기). flows 11 959줄 "나가면 남은 시간 뒤"와 1098줄 "4초를 새로 센다"가 다르다(구현은 새로 셈, 시험은 구분 못 함, planner). system.md 7-1 "새 토큰은 아직 없다" 문장이 낡았다(우표·소인 토큰은 들어감).

## QA 반려 뒤 고침 (12-22)

- 말풍선을 글꼴 준비(`document.fonts.ready`)와 묶은 것을 걷었다. 방이 준비되면 바로 보이고 자리는 `bind:clientWidth`로 다시 잰다.
- 카드는 시안 값으로 돌렸다(카드 72, 우표 60×68, 소인 34). 360×740 알림 줄 시험도 통과한다. 카드에 가는 줄 바탕(22px 줄)을 더했다.
- `load()`가 다시 돌면 `pulse`·`notice`를 비운다. `keepsake-names.test.ts`에 색 칸 검사(`isPostage`) 시험을 더했다. 해 붙이기 가지는 순수 함수 `withYear(이름, 해)`로 떼어 해 없는 이름으로 시험한다(QA 2차).
- 앞 "결정"의 카드 높이 64는 이 고침으로 72가 됐다.

## QA 2차 (qa-reviewer, 2026-12-22, HEAD 81a662b5)

- **판정: 반려** (고칠 것 하나, 작다)
- 실행: acceptance 바뀜은 test 커밋 ee941c4a뿐(구현 커밋 81a662b5는 시험을 건드리지 않음). lint 0, check 0 오류, vitest 1217 통과, acceptance vitest 통과. e2e azit-691 chromium-390·360·webkit-390 311 통과·1 건너뜀. 바뀐 기존 폴더 chromium-390 819 통과·7 건너뜀.
- 1차 사유 1(글꼴): 풀림. 글꼴 늦춤 실험(0·2.5·6초, chromium·webkit 390): 모두 방 준비 즉시(1–6ms) 기념품 안내, 약 4.0–4.1초에 쓰기 안내. 타이머 시작을 찍어 본 실행에서 효과 시작은 말풍선이 보인 때, 틱은 4.0초였다(첫 실험 한 번은 6초 늦춤에서 6.1초에 바뀌었으나 다시 재현되지 않음). 옛 `fontsReady` 코드를 되돌리면 새 시험 `with_slow_fonts_…`가 chromium-360·webkit-390에서 실패한다(잡음).
- 1차 사유 2(가는 줄 바탕): 풀림. 카드 72·우표 60×68·소인 34. 360에서 카드·스크롤 시험 통과.
- 시험이 약해졌나: 아니다. 가운데 정렬은 `padding` 비대칭·`align-items: flex-start` 뮤턴트를 두 브라우저에서 모두 잡는다. `text-align: left`는 살아남았는데, 말풍선 글이 20자 상한이라 390·360에서 한 줄(22자도 한 줄)이어서 같은 동작이다. 시험의 "두 줄" 글도 실제로는 한 줄이다(권고, test-designer). 알림 줄 시험은 멎음 기다리기 뒤에도 알림 줄이 높이를 바꾸는 뮤턴트를 잡는다.
- 고칠 것: `keepsake-names.test.ts`의 새 시험 "해가 이름에 있는 해와 다르면 해를 앞에 붙인다"는 `tree(2025)` → "2025 크리스마스 트리"라 해 붙이기 가지를 지나지 않는다. `spokenKeepsakeName`이 늘 `name`을 돌려주는 뮤턴트가 그대로 살아남는다. 노트의 "해 붙이기 가지 … 시험을 더했다"는 사실과 다르다. 해 붙이기를 이름과 해를 받는 순수 함수로 떼어 시험하거나, 시험 이름과 노트를 "지금 이름 표로는 닿지 않음"으로 고친다.
- `isPostage` 내보냄: 시험만 쓴다. 기능 폴더 안 순수 함수라 계약 밖 공개 이름은 아니다. 받아들인다(권고: 내보내기를 늘리지 않으려면 `postageIndex`에 표를 넘기는 길로 시험).
- 상한 뮤턴트(`n < POSTAGE_COUNT` 뺌)는 이제 죽는다.

## QA 3차 (qa-reviewer, 2026-12-22, HEAD 8e3e0d38, 범위 13fbd376..HEAD)

- **판정: 통과**
- acceptance diff(`ee941c4a..HEAD -- web/tests/acceptance`) 빈 출력. lint 0, check 0 오류, vitest 1217 통과, e2e azit-691 card chromium-390 17 통과.
- `withYear`: 정규식·입력이 옛 `spokenKeepsakeName`과 같아 화면 결과가 같다. 해 붙이기 뮤턴트(늘 `name`)와 숫자 경계 뮤턴트(`(?<!\d)`·`(?!\d)` 뺌)가 둘 다 죽는다.
- 노트 문장은 구현과 맞다.

## QA 4차(시험 고침) (qa-reviewer, 2026-12-22, 범위 b27a562b..837f2679, 시험만)

- **판정: 반려** (test-designer 몫 하나. 권고 하나)
- 실행: card·play chromium-390 `--workers=1` 50 통과.
- 좋음: `rangeOverFrames`는 `document.timeline`(가짜 시계 밖)으로 그리기마다 잰다. 앱의 움직임 줄이기는 `matchMedia`와 CSS `animation` 규칙이라 시험의 `element.animate` 점(1px, `aria-hidden`, `position:fixed`)에 흐려지지 않는다. 다시 누르기 시험은 페이지 시계로 2초 새로 셈을 정확히 가른다(늦은 누름이면 2초에 숨는다).
- 고칠 것(`world.ts` `watchAppearance`): 나타난 때를 "글이 DOM에 있음"으로 적는다. 명세는 "나타난 때"(보임)다. 실험: 말풍선을 마운트 뒤 1.5초 동안 숨기고 4초는 마운트 때부터 세는 뮤턴트를 넣으면 `the_play_starts_when_the_guide_appears_after_loading_not_when_the_room_opens`가 통과한다(같은 뮤턴트를 `two_guides_…_until_4s…`는 잡는다). 이 시험이 자기 문장("안 보이는 동안 시간을 쓰지 않는다")을 판정하지 못한다. `seen()`이 `shownTexts`와 같은 보임 조건(visibility·display·opacity·상자 크기)을 쓰고, `attributes: true`로 style·class 바뀜도 본다.
- 권고(`card.e2e.ts` 움직임 줄이기 시험): 알림 줄 확인이 1.5초 창 뒤로 옮겨 갔고 시계가 실제 시간이라 알림 2초까지 여유가 약 0.5초다. 느린 러너에서 새 흔들림이 될 수 있다. 누르기 전에 `freezeClock`을 부른다(반짝 재기는 `document.timeline`이라 상관없다).

## QA 5차 (qa-reviewer, 2026-12-22, 범위 cdd1e2bc..e2561a1d, 시험만)

- **판정: 통과**
- 4차 사유 풀림: `watchAppearance`가 `shownTexts`와 같은 보임 조건으로 그리기마다(`document.timeline`) 보고 처음 보인 때를 적는다. 내 뮤턴트(말풍선 `opacity` 0.2로 1.5초, 4초는 마운트부터)를 `the_play_starts_when_the_guide_appears_after_loading_not_when_the_room_opens`가 잡는다("나타난 뒤 4초 전"에서 이미 쓰기 안내).
- 4차 권고 반영: 움직임 줄이기 카드 시험이 누르기 전 `freezeClock`.
- 새로 약해지거나 흔들릴 곳: 기준점은 그리기 끝(최대 한 프레임 늦음)이라 "4초 전" 창(3.6–3.9초)의 여유 100ms 안이다. 보임 검사 중 `pointer-events`를 잠깐 바꿨다 같은 동기 구간에서 되돌려 앱에 닿지 않는다. 그리기마다 하는 DOM 훑기는 보일 때까지만 돈다.
- 실행: card·play chromium-390 `--workers=1` 50 통과.
