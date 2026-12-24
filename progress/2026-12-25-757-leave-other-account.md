# 2026-12-25 — 남기기 401 뒤 다른 계정 로그인 (#757)

- **한 일**: 새 답 남기기가 401을 받은 뒤 다른 계정으로 로그인하면 보내지 않는다. 앞 계정의 글을 지우고 글쓰기를 닫고 "로그인했어요"를 띄운다. 연출은 열지 않는다(다음 진입). 고치기의 `leaveOtherAccount` 길을 그대로 쓴다.
  - `web/src/routes/i/[code]/+page.svelte`: 401(`sendInner`)에서 로그아웃 전에 `auth.userId`를 `sessionOwner`에 적는다(세션이 있었다는 사실). `afterLogin`은 `leave`·`mine` 조건을 없애 `sessionOwner`가 있을 때 비교한다. `sessionOwner`는 `$state`다.
  - 카카오: 페이지가 새로 열려 메모리가 없어진다. `KakaoReturn`·`KakaoAction`(`hang`)에 `previousUserId`를 더해(`kakao.ts`, `platform/types.ts`, `platform/web/tab.ts`) 돌아온 `resumeKakao`가 비교한다. 다른 계정이고 닉네임이 있으면 글을 지우고 토스트만 한다. 닉네임 짓기가 남았으면 `sessionOwner`만 되살려 `afterLogin`이 비교한다. 취소·실패면 `sessionOwner`를 되살려 로그인 시트를 다시 열어도 같다.
- **결정**: 로그인 전부터 쓴 글은 `sessionOwner`가 없어 지금처럼 로그인한 계정의 답이 된다. A로 다시 로그인하면 `sessionOwner`를 비우고 한 번 보낸다. #754의 구조는 가져오지 않았다. 타이머 없음.
- **남은 일**: 계정 id가 탭 저장소에 들어간다(탭을 닫으면 사라짐): 개인정보 처리 방식 변경인지 PM 확인(`docs/legal/privacy-policy-facts.md` 101줄은 칸 이름만 고침, 정책 문장은 안 고침). `docs/design/flows/03-answer.md`·`04-login.md`의 새 답 줄은 planner 몫.
- **막힌 것**: 없음.
- **다음 시작점**: QA. `web/tests/acceptance/leave-other-account/`.
