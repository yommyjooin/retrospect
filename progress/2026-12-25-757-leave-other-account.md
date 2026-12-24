# 2026-12-25 — 남기기 401 뒤 다른 계정 로그인 (#757)

- **한 일**: 새 답 남기기가 401을 받은 뒤 다른 계정으로 로그인하면 보내지 않는다. 앞 계정의 글을 지우고 글쓰기를 닫고 "로그인했어요"를 띄운다. 연출은 열지 않는다(다음 진입). 고치기의 `leaveOtherAccount` 길을 쓴다. 기기에 새로 저장하는 값은 없다.
  - 앞 계정은 쓰던 글에 붙은 `ownerUserId`로 안다. 로그인 때 `draft.onLogin`이 다른 계정의 글을 지우면서 그 자리를 메모리에 적는다(`droppedByLogin(at)`, `answer/draft.ts`). 그 자리에 다시 쓰거나 지우거나 로그아웃하면 사라진다.
  - 번호 로그인: `afterLogin`이 새 답(`leave`)이면 `droppedByLogin`을 보고, 참이면 `leaveOtherAccount`, 아니면 보낸다.
  - 카카오: `/auth/kakao`에서 마당으로는 같은 페이지 안 이동이라 그 메모리를 그대로 읽는다. `resumeKakao`가 참이면 글쓰기를 열지 않고 "로그인했어요"만 띄운다. 닉네임 짓기가 남았으면 글쓰기를 열고 `afterLogin`이 같은 사실을 본다. 글이 그냥 없는 경우(#442)는 이 사실이 없어서 글쓰기만 열린다.
  - 세션이 끝난 뒤(401) 이어 쓴 글은 처음 쓴 계정의 글이다: 저장소 `edit`가 계정이 없으면 메모리의 앞 주인을, 새로고침 뒤에는 `load`가 기억한 저장된 글의 주인(`storedOwners`)을 잇는다. 글을 지우면(`discard`·`clearAll`·로그인 정리) 주인도 잊는다. 글이 비면(공백뿐) 그 순간 주인도 잊는다(PM 12-25): 이어 갈 앞 글(메모리 값, 불러온 글)이나 지금 글이 비었으면 주인을 잇지 않고, 빈 글은 로그인 때 다른 계정의 글로 치지 않는다. 로그인 시트가 닫히는 길(닉네임 짓기에서 ×·Esc·뒤로)은 `hadLogin` effect 한 곳(`leaveIfOtherAccountsText`)에서 본다: 로그인했고 `pending`이 새 답이며 그 자리가 `droppedByLogin`이면 `leaveOtherAccount`(로그인 전부터 쓴 글은 글쓰기에 남는다). `afterLogin`이 이미 떠나거나 보냈으면 `pending`이 바뀌어 아무것도 안 한다.
  - 기다림: `droppedByLogin(at)`은 메모리(`memory`, `storedOwners`)에서 안 사실로만 답하고 던지지 않는다. 번호 로그인 길은 기기 저장을 기다리지 않는다. 기기 저장을 읽는 길은 카카오로 돌아온 새 문서(`resumeKakao`, `{ fromStorage: true }`)뿐이다. 그 길은 저장소 읽기가 끝나기를 기다린다(메모리가 비어 읽어야만 안다. 타이머로 풀지 않는다). `onLogin`은 던지지 않는다. `afterLogin`·`resumeKakao`는 오류가 나도 보내기·글쓰기를 멈추지 않는다(`.catch(() => false)`). 로그인 전부터 쓴 글(주인 없음)과 401 뒤 새로 쓴 다른 질문의 글은 주인이 없어 로그인한 계정의 답이 된다.
- **결정**: PM 12-25 — 계정 id를 `kakaoReturn`에 두지 않는다(처음 구현 c0e21ab0은 되돌림). #754 구조는 가져오지 않았다. 타이머 없음.
- **남은 일**: `docs/design/flows/03-answer.md`·`04-login.md`의 새 답 줄은 planner 몫.
- **막힌 것**: 없음.
- **다음 시작점**: QA. `web/tests/acceptance/leave-other-account/`.
