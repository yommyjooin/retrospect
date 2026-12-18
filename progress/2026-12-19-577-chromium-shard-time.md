# 2026-12-19 — CI Chromium 샤드 시간, ci-steps 필수 검사 이름·WebKit 목록 (#577 #572)

- **한 일**:
  - #577 원인 확인(PR #571 run 50234848951, job 로그):
    - 네 샤드 모두 `Running 1398–1399 tests using 2 workers`다. 공개 레포 ubuntu 러너는 vCPU 4개이고 Playwright 기본 워커는 코어의 절반이라 2개다.
    - 걸린 시간: 1/4 11.7m, 2/4 15.9m, 3/4 12.8m, 4/4 17.8m(테스트 수는 같다).
    - 샤드는 테스트 수로 자른 연속 구간이다(Playwright `filterForShard`). 순서는 프로젝트(chromium-360 → chromium-390), 그 안은 파일 이름이다. `--list --shard=N/4`로 확인: 1·3은 account-delete…flow-01c/arrivals, 2·4는 flow-01c/arrivals…e2e/smoke. 뒤쪽 절반(flow-02·03·04, my-answer, hanmadi, history-entries 등)이 테스트마다 더 느려서 2·4가 오래 걸린다. 390이 360보다 조금 느리다.
  - `ci.yml` `web-e2e`: `--workers=4`, `--reporter=github,json`, `PLAYWRIGHT_JSON_OUTPUT_FILE`, 산출물 `pw-results-N`(7일), `nproc` 출력. 필수 검사 이름·집계 job은 그대로다.
  - #572: test-designer가 `ci-steps.test.ts`에 필수 검사 이름 세 개 정확 일치, Chromium 집계, web-e2e 워커·리포터·산출물, WebKit 목록 집합 비교를 더했다(4bfc932). 뮤테이션 (g)(i)(j)(k)(l) 각각 실패. PM이 (g)를 다시 돌려 실패를 확인했다.
  - WebKit 목록 위 주석에 "ci-steps 기대 목록도 같이 고친다"를 더했다(파일 목록 줄은 그대로, PR #559와 겹치지 않음).
  - `workflow.md` "CI가 도는 때"의 Chromium 샤드 줄을 고쳤다.
- **결정**:
  - 먼저 워커를 vCPU에 맞춘다(#566과 같은 방법, 러너 분이 늘지 않음). 샤드를 늘리는 것은 러너가 늘고, 몰림은 그대로다.
  - 시간 균형(`PWTEST_SHARD_WEIGHTS`)은 쓰지 않았다. 문서에 없는 내부 환경 변수이고, 테스트 수 비율이라 파일이 늘면 다시 맞춰야 한다. 워커 4개로 12분에 못 들면 다음 선택지다. 그때 `pw-results-N`의 테스트별 시간을 근거로 쓴다.
- **남은 일**: QA → PR #580 ready → CI run에서 네 샤드 12분 안, WebKit 12분 안, 실패 수가 늘지 않음 확인.
  - #577 5번(main WebKit 두 실패 재현)과 #579는 frontend-dev가 `fix/579-kakao-delete-401`(../retro-579)에서 조사 중이다. 결과에 따라 이 PR 또는 따로.
- **막힌 것**: 없음.
- **다음 시작점**: PR #580 CI의 "web e2e (N/4)" 로그 `Running N tests using 4 workers`와 시간, 산출물 `pw-results-N`.

## QA (qa-reviewer, 2026-12-19): 통과, CI 확인 남음

- 기존 ci-steps 검사는 줄지 않았다(더한 줄만). 원인 주장(연속 구간, 2·4가 뒤쪽 절반, 워커 2)을 `--list --shard`와 job 로그로 다시 확인했다.
- `PLAYWRIGHT_JSON_OUTPUT_FILE`은 설치된 1.65.2 소스로 확인했다. 파일이 정해지면 JSON이 로그에 나오지 않고, 종료 코드는 그대로다.
- 뮤테이션 13개 중 12개를 잡았다. 살아남은 하나는 server 집계 job의 `always()` → `!cancelled()`다. 이번 PR 전부터 있던 빈틈이라 후속 이슈로 만든다.
- 산출물에는 비밀이 없다(MSW 모의 API, 가짜 번호·토큰).
- CI에서 확인: `nproc` 4, `using 4 workers`, 네 샤드 12분 안, 실패·flaky 없음, `pw-results-1~4` 올라감, WebKit 12분 안.
