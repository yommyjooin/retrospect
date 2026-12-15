> 독자: frontend-dev(구현), qa-reviewer, PM. 작성: test-designer(이슈 #400 Q12-400b), 2026-12-15. 상태: 구현 전.

# 인수 테스트: 더보기 "연결된 로그인" 가린 번호의 스크린리더 이름

명세: `docs/content/linked-login-copy.md` 1절(틀 "휴대폰 번호 {앞3}, 가운데 가림, 끝 {끝4}, 나에게만 보여요", 한글 숫자 이름), `docs/design/flows/12-more.md` "연결된 로그인 줄의 번호" 표(Q12-400b·c), 계약 `contracts/auth.md` "계정 모양"(`user.phone` = `mask_phone`). 이 폴더의 파일은 구현이 고치지 않는다.

- 스크린리더 이름은 접근성 트리(`ariaSnapshot()`)로 본다. `aria-label`이든 숨긴 글이든 트리에 문장이 들어가면 된다. 역할 없는 요소의 `aria-label`은 트리에 들지 않을 수 있다(문구 문서 "반영할 곳").
- 가짜 API: `../nickname-change/fake-api.ts`를 그대로 쓰고 `GET /auth/me`만 계약 모양으로 덮는다(`helpers.ts`).
- 실행(`web/`): `npx playwright test tests/acceptance/more-linked-login --project=chromium-390 --project=webkit-390`
- CI 목록(`tests/rules/ci-steps.test.ts`, ci.yml)에 `more-linked-login/sr-name.e2e.ts`를 더하는 일은 frontend-dev 몫이다.
