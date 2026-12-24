> 독자: frontend-dev(구현), qa-reviewer, PM. 작성: test-designer(이슈 #757), 2026-12-25. 상태: 구현 전. 다른 계정 시험은 실패가 정상이고, 같은 계정·로그인 전 시험은 지금 동작을 지킨다.

# 인수 테스트: 남기기가 401을 받은 뒤 다른 계정으로 로그인 #757

이 폴더의 파일은 구현이 고치지 않는다. 테스트가 틀렸다고 생각하면 고치지 말고 보고한다(`docs/engineering/testing.md`).

실행(`web/`): `npx playwright test tests/acceptance/leave-other-account --project=chromium-390 --workers=1`

## 명세 문장과 테스트

이름의 끝 `__phone`·`__kakao`는 로그인한 길이다.

| 문장 | 근거 | 테스트(`leave-other-account.e2e.ts`) |
|---|---|---|
| A의 남기기가 401 → 번호로 B 로그인: 보내지 않는다. A의 글을 모두 지운다. 글쓰기와 시트를 닫는다. 마당은 B의 것이다. 토스트는 "로그인했어요"다 | `03-answer.md` "고치기 중 `401`과 계정" 다른 계정 줄(번호·카카오), Q3-170b, `web-client-parts.md` 2-5 | `leave_401_then_phone_login_as_another_account_sends_nothing_and_closes_everything__before_reveal`, `…__after_reveal_unseen` |
| 위 × 카카오. 돌아온 화면에 A의 글이 한 번도 보이지 않는다 | 같은 줄. 돌아오는 곳은 `04-login.md` "돌아갈 곳" | `leave_401_then_kakao_login_as_another_account_sends_nothing_and_never_shows_the_text__before_reveal`, `…__after_reveal_seen` |
| 위 × B가 그 질문에 답이 있음: B의 답은 그대로다. 글쓰기가 열리지 않는다 | 같은 줄(글쓰기를 닫는다) | `leave_401_then_another_account_with_an_answer_there_keeps_it_and_sees_no_writer__*` |
| 위 × 질문 줄, 글쓰기, 새로고침 뒤: A의 글(다른 질문에 쓰던 글도)이 없다. B가 쓴 글은 B의 답으로 남는다 | 같은 줄("그 밖의 앞 계정 쓰던 글", "화면 어디에도 남지 않는다") | `leave_401_then_another_account_never_finds_the_texts_in_rows_or_writer_even_after_reload__*` |
| A의 남기기가 401 → A로 다시 로그인: 이어 보낸다. 답은 하나다. "남겼어요" | `03-answer.md` 같은 계정 줄, `04-login.md` "돌아갈 곳" 남기기 줄 | `leave_401_then_login_as_the_same_account_leaves_the_text_once__*` |
| 로그인 전에 쓴 글은 로그인한 계정(B)의 답이 된다 | `web-client-parts.md` 2-5(`ownerUserId`가 `null`인 글) | `text_written_before_any_login_becomes_the_answer_of_whoever_logs_in__*` |

## 알아 둘 것

- 다른 계정 줄은 고치기의 표에 있다. 새 답 남기기는 Q3-170b와 `web-client-parts.md` 2-5에서 같은 결과가 된다: 앞 계정이 붙은 글을 로그인 성공 때 지우므로 보낼 글이 없다.
- `…__after_reveal_unseen`은 B가 로그인한 때에는 공개일 연출을 열지 않고 새로고침 때 여는 것도 본다. 이 문장의 근거는 #754 명세(`login-change-754.md` "일어난 일" 12)에만 있다.
- 카카오로 B가 되고 연출을 아직 안 본 경우의 연출은 여기서 보지 않는다. 시험은 연출을 이미 본 B를 쓴다.
