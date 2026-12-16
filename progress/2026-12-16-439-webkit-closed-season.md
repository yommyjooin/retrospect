# 2026-12-16 — WebKit 닫힌 시즌 읽기 전용 글쓰기 Backspace·Tab (#439)

## CI (PR #446)

- 필수 검사 모두 통과. "web e2e (WebKit 390)" 7분 25초(playwright 단계 6분 54초, 그전 1~3분). chromium 샤드 10~13분보다 짧아 CI 전체 시간은 늘지 않았다. 두 폴더 전체를 그대로 둔다.
- "web e2e (3/3)" 첫 실행은 러너 문제로 실패했다(브라우저 설치 중 packages.microsoft.com apt 저장소 403, 테스트 시작 전). 실패한 job만 다시 돌려 통과했다.
- 다음: 대표 머지 승인. #441은 PM이 분류한다.

## QA 2차 (통과)

- R1 닫힘: 뮤테이션 M2가 새 테스트 6개(chromium 3, webkit 3)에서 잡힌다.
- closed-season chromium-390+webkit-390 128 통과(흔들림 없음), diary chromium-390 150 통과, vitest 817, svelte-check 0, eslint 0. 기존 인수 테스트 diff 없음.
- M6(Backspace 막기에서 textarea 조건을 지움)는 살아남는다. 버튼 위 Backspace를 정한 명세가 없어 반려 사유가 아니다.
- QA 발견(#441에 보탬): 닫힌 글쓰기의 기본 포커스는 "닫기" 버튼이다. 그 자리에서 Backspace를 누르면 WebKit은 글쓰기를 닫는다(열린 시즌 "남기기" 버튼에서도 같다). 버튼 위 Backspace에 대한 WebKit의 일반 동작이고, 이번 변경 때문에 생긴 것이 아니다.

## QA 1차 (반려)

- R1: 열린 시즌 글쓰기에서 Backspace로 글자가 지워지는지 보는 테스트가 없다. 뮤테이션 M2(`PaperWriter.svelte:91`에서 `closed &&`를 지움)가 chromium 779개에서 살아남았다.
- 조치: test-designer가 `web/tests/acceptance/closed-season/open-season-backspace.e2e.ts`(반례 3개: 공개 전 열린 시즌, 다시 연 시즌, 공개 후 열린 시즌)와 README를 더했다(1ad3402). 원래 구현 chromium·webkit 6/6 통과, `closed &&`를 지운 구현 6/6 실패. WebKit job에서도 돈다. PR에 acceptance-change 라벨이 필요하다.
- 그 밖의 결과: webkit-390 두 폴더 204 통과, 7 실패(모두 시트 열기 전, `--workers 1`로 다시 돌려 통과. 다른 작업 폴더의 Playwright와 같이 돌아 흔들림). Backspace 25개·Tab 10개는 WebKit에서 모두 통과. chromium-390 closed-season+diary+flow-02 317 통과. vitest 817, svelte-check 0, eslint 0. 뮤테이션 M1·M3·M5 잡힘, M4는 WebKit에서만 잡힘.

브랜치 `fix/439-webkit-closed-season`. 처음에는 #426(PR #438, 3d912f9) 위에 쌓았다. #438이 머지된 뒤 `origin/main`(3243b7e)을 merge했다(f905abf). 충돌은 문서 7개(#445가 고친 것, main 쪽을 씀), `PaperWriter.svelte`(이 브랜치 쪽), closed-season README(이 브랜치 쪽, 표 내용은 같음)였다. main의 web·server·CI 코드는 3d912f9와 같아서 QA 결과는 그대로 유효하다.

## 35개 실패 원인 표

기준 실행: 3d912f9, `--project=webkit-390 --workers 2 tests/acceptance/closed-season tests/acceptance/diary` → 35 실패, 176 통과. 같은 테스트는 chromium-390에서 모두 통과했다.

| 묶음 | 수 | 실패 줄 | 원인 | 판정 | Chromium |
|---|---|---|---|---|---|
| A. Backspace 뒤로 가기 | 25 | `closed-season/helpers.ts:162`, `diary/closed-save.e2e.ts:356` "글자를 쳐도 그대로"(textarea 없음) | 읽기 전용 textarea에서는 편집이 일어나지 않는다. WebKit은 그 Backspace를 브라우저 뒤로 가기로 보낸다. 첫 Backspace 뒤에 `popstate`가 생기고 글쓰기(기록 항목을 씀)가 닫힌다. 로그로 확인했다: bs1 뒤 textarea 0개, popstate 1번 | 실제 동작 결함. 구현을 고친다 | 통과(textarea 그대로) |
| B. Tab 가두기 | 10 | `closed-season/helpers.ts:247` "Tab/Shift+Tab 뒤에도 글쓰기 안(n번째)" | `PaperWriter` 가두기는 처음·끝 요소에서만 막고 가운데는 브라우저 기본 순서에 맡겼다. WebKit(Safari 기본 설정)은 Tab이 버튼을 건너뛴다. 그래서 textarea에서 Tab을 누르면 마지막 버튼을 건너뛰고 대화 상자 밖으로 나간다. 열린 시즌 반례 2개도 같은 원인이다 | 실제 동작 결함. 구현을 고친다 | 통과 |
| 타이밍·테스트 환경 | 0 | — | 없음 | — | — |

A 25개 안에 "다시 연 시즌" 반례 2개(`reopened_season_*`)가 있다. 이 테스트도 먼저 닫힌 시즌에서 `expectReadOnlyWriter`를 부른다.

## 한 일

- frontend-dev: `web/src/lib/features/answer/PaperWriter.svelte` `onkeydown` (fd1e589)
  - 닫힌 시즌(`closed`)의 textarea에서 Backspace는 `preventDefault`. 열린 시즌 편집은 그대로다.
  - Tab·Shift+Tab은 항상 `preventDefault`하고, 목록에서 다음·앞 요소로 직접 옮긴다. 끝과 처음은 이어진다.
- PM: CI WebKit job에 `tests/acceptance/closed-season`·`tests/acceptance/diary` 폴더 전체를 더했다. `ci.yml`, `web/tests/rules/ci-steps.test.ts`(폴더 두 줄 확인. 한 줄을 지우면 실패하는 것을 확인), `docs/engineering/workflow.md` 60줄(af99200, 8caddf1).
- 기존 인수 테스트는 고치지 않았다. QA 1차 뒤 반례 테스트 파일 하나를 더했다(acceptance-change 라벨 필요).

## 결정과 이유

- 두 묶음 모두 실제 Safari에서도 생길 동작으로 본다. 테스트 탓이 아니다. B는 Safari 기본 설정("Tab으로 웹 페이지의 각 항목 강조" 꺼짐)과 같다. A는 실제 iPhone·iPad Safari에서 재현하지 않았다. 막는 코드는 Chromium 동작을 바꾸지 않아 해가 없다.
- CI WebKit 범위(PM 판단): 처음에는 `before-reveal`·`closed-save` 두 파일로 정했다. 그 뒤 이 기계의 WebKit이 깨져(아래 "막힌 것") 로컬에서 두 폴더를 확인할 수 없게 됐다. 그래서 두 폴더 전체(211개)를 CI에서 돌린다. 이유: 기준 실행에서 35개 말고 흔들림이 없었다. WebKit job(지금 1~3분)이 chromium 샤드(약 10분)보다 짧아 CI 전체 시간은 늘지 않을 것으로 본다. **CI에서 WebKit job이 chromium 샤드보다 길어지면 두 파일로 줄인다.**

## 확인 결과

- chromium-390, 두 폴더: 211 통과(2.3분, PW_PORT=4439).
- webkit-390, 두 폴더: PM 실행 때는 이 기계의 WebKit 클릭이 고장 나 확인하지 못했다. QA 1차 때는 고장이 없어져 확인했다(위 "QA 1차").
- frontend-dev: svelte-check 0 오류, eslint 통과, vitest 816개 통과. WebKit 점검 시험(JS click으로 열고 같은 도우미 `expectReadOnlyWriter`·`expectFocusStaysInsideWriter`)은 통과. 임시 파일은 지웠다.

## 막힌 것

- 이 Mac의 Playwright WebKit(webkit-2388, 1.65.2)은 실제 클릭이 모두 실패한다. 빈 페이지의 버튼 하나를 `page.click`해도 `<html> intercepts pointer events`로 시간 초과가 된다. 저장소 코드와 상관없다. 기준 실행(같은 날 앞 시간)에서는 정상이었다. 원인은 못 찾았다(화면 배율·다른 작업 폴더 Playwright 동시 실행 의심). 이 상태에서는 webkit-390 결과를 믿지 않는다.
- 다른 작업 폴더(feature-433)가 4173 포트를 쓴다. 로컬 e2e는 `PW_PORT`로 다른 포트를 준다.

## 남은 일

- 머지 승인 대기(PR #446).
- 후속 이슈 #441: WebKit에서 편집할 수 없는 요소(버튼 등)에 포커스가 있을 때 Backspace가 뒤로 가기가 되는지. 이번 수정은 읽기 전용 textarea만 막는다.

## 다음 시작점

- PR 본문과 CI "web e2e (WebKit 390)" 로그. 실패하면 `web/src/lib/features/answer/PaperWriter.svelte` `onkeydown`부터 본다.
