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

## CI 1차 (PR #580 run 50324797564, 워커 4·샤드 4) → 샤드 5개로

- 네 샤드 모두 `nproc` 4, `Running 1471–1473 tests using 4 workers`. 실패·flaky 0.
  - 테스트 시간 7.9, 9.8, 7.9, 11.4분. job 시간 8분 49초, 10분 22초, 8분 27초, **12분 3초**(4/4가 12분 기준을 3초 넘음). 테스트 수가 #571 때보다 샤드마다 약 73개 많다.
- WebKit job은 테스트를 돌리지 않았다. "The job was not acquired by Runner of type hosted"(macOS 러너 부족, #566과 같음). 이 PR의 변경과 상관없다.
- `pw-results-1~4`의 테스트별 시간: 워커 시간 합이 30.2, 37.9, 30.5, 44.1분이다. 4/4가 평균의 1.24배다. 느린 파일은 history-entries/reveal-back(2.5분), my-answer/replace-confirm-401(1.9분) 등 뒤쪽 절반에 있다.
- 같은 데이터로 나눠 보기(시뮬레이션, 시간은 실제와 0.1–0.6분 안: 7.8, 9.6, 7.4, 10.8. 다만 경계는 150개 넘게 어긋났다. 실행 중 스킵을 뺐고 공용 모듈 테스트를 spec.file로 정렬했기 때문이다. QA가 스킵 포함·최상위 suite file 순서로 다시 계산: 4샤드 7.5/9.5/7.6/11.0, 5샤드 [5.8, 7.8, 6.4, 6.6, 9.1], 6샤드 최대 7.8. 다음에 균형을 볼 때는 이 방식으로 계산한다): 샤드 5개 [6.3, 7.4, 6.6, 6.4, 9.0], 샤드 6개 최대 7.8, 샤드 4개 + 무게 29:23:29:20 최대 9.0.
- **결정**: 샤드 5개. 이유: Playwright 문서에 있는 방법이고, 테스트가 늘어도 다시 맞출 값이 없다. 무게(`PWTEST_SHARD_WEIGHTS`)는 테스트 시험용 내부 환경 변수이고 문서 안내에 없으며, 파일이 늘 때마다 무게를 다시 맞춰야 한다. 러너 분은 샤드 하나의 준비 시간(약 1–1.5분)만 는다.
- ci-steps: 샤드 5개·job 이름 `/5` 검사로 고쳤다. 뮤테이션(샤드 [1..4], `/4`, job 이름 `/4`) 각각 실패 확인.

## QA 델타 (fdcc338): 통과(CI 확인 남음)

- 집계 job은 그대로이고 needs.web-e2e가 matrix 전체를 본다. 필수 검사 목록(브랜치 보호 API)에 샤드 이름은 없다. 뮤테이션 4개(matrix [1..4], `/4`, job 이름 `/4`, 집계가 webkit 결과를 봄) 모두 잡힘.
- 권고 반영: ci.yml 샤드 주석을 4샤드 때 일로 고쳐 씀, 위 시뮬레이션 문장 고침. 5/5 예상 job 시간 약 10–10.5분, 여유 1.5–2분. 테스트가 늘면 5/5가 먼저 12분에 닿는다.

## CI 2차 (run 50328158803, 워커 4·샤드 5)

- 다섯 샤드 job 시간: 6분 56초, 8분 32초, 7분 37초, 8분 14초, 8분 12초. 모두 12분 안.
- 3/5에서 한 시험이 실패했다: `[chromium-390] azit-layout/season-band.e2e.ts:279 yard_link_stays_visible_in_the_scrolled_state`, `scrollToY`의 poll이 Expected 800, Received 790.
- 원인(test-designer 측정, QA 재현): 남의 아지트 시즌 안 화면은 첫 답이 보인 뒤 답마다 `GET /answers/{id}/comments`를 받는다. 응답이 오면 답 높이가 바뀐다(390: 문서 1790 → 1758, 360: 1790 → 1835). 시험이 그 전에 `scrollTo(800)`을 하면 Chromium 스크롤 앵커가 scrollY를 790(390)·816(360)으로 옮긴다. 워커 4개에서 가짜 API 처리가 늦어져 이 틈에 걸리기 쉬워졌다. 테스트끼리 나누는 상태는 아니다. 고치기 전 코드도 로컬 `--repeat-each=3 --workers=4`에서 한 번 실패했다(360, 816).
- 고친 것(test-designer, 5ae031c dbb7670): `azit-layout/helpers.ts`에 `countPending`·`settled`(끝나지 않은 요청 0 + 문서 높이가 두 프레임 같음). `season-band.e2e.ts`의 `openSeason` 끝과 `page_with_nothing_to_scroll…` 높이 재기 전, `wide.e2e.ts` 시즌 안 시험에 넣었다. 단언·skip·시간 제한은 그대로다. 불러오는 중을 보는 시험은 `openSeason`을 쓰지 않아 그대로다.
- 전·후: 한마디 응답을 스크롤 직후에 풀면 고치기 전 매번 실패, 고친 뒤 매번 통과. `tests/acceptance/azit-layout --repeat-each=5 --workers=4` 1080 passed.
- QA(qa-reviewer): 통과. 앱 뮤테이션 3개(스크롤하면 마당 보기 숨김, ← 줄 position: static, 마당 보기 visibility: hidden) 모두 잡힘. 시간은 늘지 않음.
- 인수 테스트 파일을 바꾸었으므로 `acceptance-change` 라벨(PM).
- 남은 일(후속 이슈): 한마디를 받으면 답 카드 높이가 32–45px 바뀌어 빨리 내린 사람은 화면이 튀는 것을 본다. 명세 위반은 아니다.
