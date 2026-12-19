# #589 server 테스트 샤드 시간, #581 server 집계 job 검사

세션 C3(retrospect-a8), 브랜치 `ci/589-server-shards`, 2026-12-19.

## 한 일

- #581: `ci-steps.test.ts`가 server 집계 job을 확인한다(821fed1). 확인하는 것: needs가 정확히 `[changes, server-test]`, if가 server-test의 if에서 `!cancelled()`만 `always()`로 바꾼 것, server-test의 if 전체, `test "$TESTS" = "success"`, continue-on-error와 재실행 없음. 뮤테이션 8개를 모두 잡았다. 이슈가 요구한 셋(always→!cancelled, needs에서 server-test 빼기, 결과 검사 줄 지우기)도 들어 있다.
- #589: server 테스트 샤드를 3개에서 5개로 늘렸다. 워커는 2개 그대로다(0c10958). `.test_durations`를 다시 만들었다. `ci-steps.test.ts`가 matrix(1/5~5/5, 직렬), `--splits 5`, 직렬 명령, fail-fast를 확인한다(뮤테이션 4개 잡음). `workflow.md`, `server/README.md`의 3을 5로 고쳤다.

## 근거

- CI 샤드 시간(3개, 워커 2): run 50334743931 18.6/17.3/12.6분, 그 앞 17.3/14.0/17.2분, run 50449753048 16.0/16.4/9.7분(테스트 3398–3399개씩). 4dd5b73 run에서 1/3은 같은 3399개로 12.2분이었다.
- 로컬 전체(-n 6, Mac): 10196개, 5.99분, 테스트 시간 합 34.4분. 옛 `.test_durations`는 12-07 판이고 4868개, 18.8분이었다.
- 옛 파일로 나눈 묶음을 새로 잰 시간으로 더하면 11.7/11.5/11.1분이다. 새 파일로는 11.5/11.5/11.5분이다. 그래서 나누기는 원인이 아니다. 느린 샤드가 실행마다 다르므로 러너 속도 차이로 본다(WebKit에서도 같은 테스트가 12.6분과 19.3분이었다, #595).
- 워커를 늘리지 않은 이유: vCPU 4개를 Postgres 컨테이너와 나눠 쓴다. 잠금 시간 제한(2초 등)을 재는 테스트가 있다(`test_auth_verify_lock_timeout.py`, `test_reveal_migration_0014.py`). 샤드를 늘리면 러너마다 부하가 같다. 러너 준비 시간이 샤드마다 약 0.5분 더해진다(CI 로그: job 시작부터 pytest까지 약 22초, 끝난 뒤 약 2초). 공개 레포라 비용은 없다.

## 남은 일

- PR CI에서 샤드 5개가 모두 12분 안인지 본다(완료 조건).
- QA 통과(12-19, qa-602): 샤드 1–5 합집합 = not serial 10196개, 중복·누락 0. 뮤테이션 13개 중 11개 잡음. 권고 반영: 준비 시간 0.5분으로 정정, server-test `timeout-minutes: 20` 검사(M8 잡음), 샤드 명령에 `--durations=30`(CI에서 느린 테스트를 로그로 본다).
- QA가 본 위험: "러너 속도 차이"가 틀리고 CI에서만 느린 테스트가 한 샤드에 몰리면 약 12.5분이 될 수 있다. PR CI 시간이 판정 기준이다.

## 다음 시작점

- `.github/workflows/ci.yml` `server-test`
- `server/.test_durations`(다시 만들기: `server/README.md`)
