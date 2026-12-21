# 2026-12-21 — auth-check-failure를 CI WebKit 목록에 넣음 (#621)

- **한 일**: `ci.yml` web-e2e-webkit와 `ci-steps.test.ts` 기대 목록에 `tests/acceptance/auth-check-failure`를 더했다. `workflow.md`·두 폴더 README의 옛 서술을 고쳤다.
- **결정**: `auth-late-check`는 넣지 않는다. #603의 이유(브라우저와 상관없는 JS 상태와 BroadcastChannel, 끊김·떠남 시험 없음)가 지금도 맞다(그 폴더에 abort·leaving·goBack 없음, #627 이후 시험 변경 없음).
- **로컬 측정**(webkit-390, 워커 3, 3번씩): auth-check-failure 94개 3번 모두 통과(약 35초). auth-late-check 49개 3번 모두 통과(약 23초). 흔들림 없음.
- **샤드 시간 추정**: 현재 939개가 샤드 합쳐 보통 11.6–14.6분(느리면 19.3분)이라 개당 약 0.8–1초 몫. 94개를 더하면 두 샤드 합쳐 약 1–1.5분, 샤드당 약 0.5–0.8분 늘어난다(로컬 35초는 같은 워커 3개 기준).
- **되돌림 확인**: `src/`를 #627 이전(af3eb35)으로 되돌려 webkit-390에서 `leaving_*` 10개를 돌리니 4개 실패(diary·more·azit의 auth_me 확인 중 떠남, diary 두 번 뒤로), 6개 통과. 앱 고침이 있으면 모두 통과. 즉 이 시험은 WebKit에서 #609를 잡는다. 통과한 6개(profile 확인 중 떠남, seasons, first_address)는 되돌린 상태에서도 통과해 그 몫은 못 잡는다. 되돌림은 커밋하지 않았다.
- **남은 일**: PR CI의 WebKit 두 샤드가 초록인지 본다.
- **막힌 것**: 없음.
- **다음 시작점**: `.github/workflows/ci.yml` web-e2e-webkit.
