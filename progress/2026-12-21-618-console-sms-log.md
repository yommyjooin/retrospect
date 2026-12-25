# 2026-12-21 — console 문자 발송기가 번호 끝 4자리를 로그에 남김 (#618)

- **한 일**:
  - 계약(b6a84f9): `server-foundation.md` "`app.sms`". `ConsoleSender`와 `SolapiSender`의 기록에 번호의 어떤 부분도 없다(`mask_phone` 결과와 끝 4자리 포함). `SMS_SENDER=console`이 운영에 잘못 설정되어도 같은 규칙이다.
  - 인수 테스트(f4441f4, test-designer): `server/tests/acceptance/test_sms_console_log.py`를 새로 썼다. `test_sms.py`에서 마스킹한 번호를 기대하던 테스트 하나를 지웠다. 고치기 전 코드에서 18개가 실패했다. 변형 8개를 돌렸고, 모두 잡혔다.
  - 구현(5cb837d, backend-dev): `ConsoleSender`는 `sms not sent (console) chars=<n>`만 기록한다. `mask_phone` import를 지웠다. 같은 커밋에서 단위 테스트 문구와 `server/README.md` 132행도 고쳤다. pytest 전체 10604개가 통과했다. ruff, format, mypy, lint-imports도 통과했다. acceptance diff는 비어 있다.
- **결정**: PM 판단(12-21), 방향 (나)를 골랐다: console 발송기가 번호를 아예 기록하지 않는다. (가)(운영이면 앱이 뜨지 않음)는 하지 않는다. 이유는 셋이다.
  - 운영을 가리는 설정이 없다. (가)를 하려면 새 설정과 배포 변경이 필요하다.
  - (나)만으로도 설정이 틀렸을 때 번호가 남지 않는다.
  - console은 원래 인증번호를 기록하지 않았다. 그래서 로컬에서 인증번호를 보는 방법(`create_app(sms_sender=...)`, `sent`)은 그대로다. 테스트 `test_console_default_app_still_lets_a_local_developer_read_the_code_from_sent`가 이것을 확인한다.
- **grep 결과(해야 할 것 4)**: `server/app`의 로그·print 호출 가운데 번호를 넣던 곳은 `sms.py:43` 한 곳뿐이었다. `mask_phone`의 다른 사용처(`features/auth/service.py`)는 API 응답 `user.phone`에 쓰이고, 로그에는 쓰이지 않는다. 앱 수준 인수 테스트는 OTP 요청 동안 모든 로거와 stdout/stderr를 검사하고, 그 출력에 끝 4자리가 없음을 확인한다. 새 이슈는 필요 없다.
- **계약 모호점(test-designer, 반영 안 함)**: 네 가지가 있다.
  - stdout/stderr 범위
  - 정수로 쓴 4자 미만 숫자
  - 숫자 사이의 구분 글자
  - Solapi 문장이 "4자 연속" 규칙보다 좁음
  구현이 번호를 아예 기록하지 않으므로 지금은 문제가 없다. 다음에 `app.sms` 기록을 바꾸면 이 네 가지를 다시 본다.
- **남은 일**: QA → 초안 PR → ready → CI → 대표 머지 승인. 그 뒤에 로컬 DB `retrospect_test_618`과 작업 폴더 `../retrospect-618`을 지운다.
- **막힌 것**: 없음.
- **다음 시작점**: `server/app/sms.py`의 `ConsoleSender.send`, `server/tests/acceptance/test_sms_console_log.py`.

## QA (2026-12-21, qa-reviewer): 통과

- 바꾼 쪽 pytest 937개, ruff·format·mypy·lint-imports가 모두 통과했다.
- 수동 뮤테이션 5개를 모두 인수 테스트가 잡았다.
- mutmut(`app/sms.py`, sms 테스트로 좁혀서 돌림)에서 239개 가운데 207개가 잡혔다. 살아남은 32개는 모두 이번에 바꾸지 않은 `SolapiSender`에 있다.
- 보안 점검에서 OTP 경로로 번호가 새는 길을 찾지 못했다.
- 후속 이슈로 남긴다(반려 사유 아님):
  - `contracts/auth.md` 48행과 `server/README.md` 505행은 로그에 `mask_phone` 결과를 허용한다. 이것은 `docs/ops/logging.md` 231행, `app.sms` 새 규칙과 어긋난다.
  - Solapi 테스트를 보강한다: 성공 때 4자 연속 숫자 검사, 실패 때 `invalid_recipient`.
  - `SolapiSender`에서 살아남은 뮤턴트를 다시 확인한다.
- 이슈 본문의 입력 `docs/legal/privacy-policy-facts.md`는 main에 없다. 개인정보 처리방침 PR #620 쪽 파일로 보인다.
