# #367 닉네임 바꾸기 인수 테스트 흔들림 두 개

## 한 일
- 원인 1 (undo.e2e.ts `pauseClock`, retry-timeout.e2e.ts의 같은 함수): 날짜 문제가 아니다. 시계는 fake-api가 `NOW`로 install해 두고 실제 시간만큼 흐른다. 테스트가 브라우저의 지금 `t`를 읽고 `pauseAt(t + 1)`을 부르기까지 1ms보다 오래 걸리면 `t + 1`이 이미 지난 때라 "Cannot fast-forward to the past"가 난다(경합).
- 고침: `pauseClock`을 `helpers.ts`로 옮겼다. 그 오류가 나면 다시 읽어서 멈춘다. Playwright `pauseAt`은 먼저 멈춘 뒤 앞으로 감기 때문에(playwright-core 1.65.2 clock.ts), 오류가 난 뒤에도 시계는 멈춰 있다. 멈춘 지금을 다시 읽어 그 자리에서 `pauseAt`한다(0ms 감기). 기대값은 바꾸지 않았다.
- 원인 2 (branches.e2e.ts:250): 화면 버그가 아니다. `200`이 아닌 응답이 오면 시트가 닫힌다(flows 12-more.md 화면 순서). 그런데 토스트가 보인 순간에는 시트가 아직 닫히는 중이다. 이때 시트의 "바꾸기"와 주 버튼 "바꾸기"가 함께 잡힌다. 고친 테스트를 반복해 돌렸을 때 시트는 늘 사라졌다. 원래 테스트는 로컬에서 60번에 1번 같은 오류로 재현됐다.
- 고침: 주 버튼을 누르기 전에 `expect(sheet(page)).toHaveCount(0)`(시트가 닫힌다)를 더했다. 명세 문장을 하나 더 확인하므로 기대값이 더 강해졌다.

- 확인: undo·retry-timeout·branches 세 파일 전체를 `--repeat-each=20 --workers=8`로 chromium-360·390에서 돌렸다. 1640 passed, 0 failed.

## 결정과 이유
- 선택자를 시트 밖으로 좁히지 않고 시트가 닫히기를 기다렸다. 이유: 명세는 시트가 닫히는 것을 요구한다. 시트가 닫히지 않으면 이 테스트가 실패해야 한다.

## 남은 일
- 인수 테스트를 바꿨으므로 PR에 `acceptance-change` 라벨이 필요하다(PM).

## 다음 시작점
- `web/tests/acceptance/nickname-change/helpers.ts` `pauseClock`, `branches.e2e.ts` 244행 테스트
