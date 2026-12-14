# 2026-12-15 #362 2번·#379 인수 테스트: 인증번호 화면 다시 받기와 머리 ←

> 작성: test-designer. 브랜치 `test/362-otp-acceptance`. 구현(`web/src`)은 읽지도 고치지도 않았다.

## 한 일

- `web/tests/acceptance/flow-01/otp-resend-back.e2e.ts`(로그인 시트) 새로 씀, 41개: ← 뒤 history 그대로, 받은 기록이 localStorage·sessionStorage에 없음, 503 기록으로 돌아오면 문구 21, 0:00 뒤 다시 받기 끊김·500은 한 줄(27·28)만, 0:00 뒤 확인 멈춤, 잠금 중 0:00(Q4-362a B), 확인 요청 중 ←, 다시 받기 요청 중 ←.
- `web/tests/acceptance/account-delete/otp-zero.e2e.ts`(계정 삭제) 새로 씀, 9개: 0:00 뒤 다시 받기 끊김·500, 0:00 뒤 확인 멈춤, 잠금 중 0:00.
- 두 폴더 README "파일과 명세"에 한 줄씩 더함. 기존 테스트는 바꾸지 않았다.

## 결과 (chromium-390, 바꾼 파일만)

42개 통과, 8개 실패. 실패 8개는 모두 #379 몫이다(구현 전 실패 예상):
- 로그인: `six_digits_typed_after_0_00_send_no_verify_request`, `code_started_before_0_00_and_finished_after_0_00_is_not_verified`, `lock_then_0_00_shows_only_the_lock_line_20_and_not_line_15`, `lock_then_0_00_does_not_announce_line_15_as_an_alert`, `lock_then_0_00_keeps_the_code_field_off_and_sends_nothing`(칸 꺼짐은 통과. 15 `alert`가 남아 실패)
- 계정 삭제: `delete_six_digits_typed_after_0_00_send_no_post_me_delete`, `delete_code_started_before_0_00_and_finished_after_0_00_is_not_sent`, `delete_lock_then_0_00_shows_only_the_lock_line_20_and_not_line_15`

## 결정과 이유

- 받은 기록이 저장소에 없음은 모양을 모르므로 "받기·←·돌아옴 앞뒤로 local·session 저장소가 같다"와 "새로고침 뒤·새 탭에서는 같은 번호가 새 요청"으로 본다.
- 잠금 꼬리표는 응답 때의 정확한 문장으로 본다(로그인 Retry-After 3000 → "50분쯤", 삭제 700 → "15분쯤"). flows 4 "길이 표시": 문장은 응답을 받은 때의 값으로 한 번 고르고 화면에서 줄여 세지 않는다(QA 권고로 정규식에서 바꿈).
- 0:00 뒤 칸이 꺼져 있으면(명세에 없음) 적지 않고 요청 없음만 본다.
- 다시 받기 요청 중 ← 뒤 429·500·끊김이면, 앞 기록은 0:00이 지나 없으므로 같은 번호는 새 요청이다(flows 4 머리 ← 표 "0:00이 지났으면 기록이 없다").

## 남은 일

- frontend-dev가 #379로 위 8개를 통과시킨다.
- CI `web-e2e`의 e2e 목록 검사(ci.yml, `tests/rules/ci-steps.test.ts`)에 새 파일 두 개를 넣을지 PM이 정한다. `testMatch`가 이미 줍는다.

## 다음 시작점

`web/tests/acceptance/flow-01/otp-resend-back.e2e.ts`, `web/tests/acceptance/account-delete/otp-zero.e2e.ts`
