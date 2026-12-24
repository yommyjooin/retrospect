# #737 참여자 질문 추가·마감 정하기·계정 삭제 접힌 목록 (웹)

브랜치 `feat/737-contribute-web`, 작업 폴더 `../retro-737w`.

## 한 일
- A 참여자 보기: 질문 시트 [질문] 아래 "질문 추가하기" → 질문 목록(`QuestionList`·`SwipeRow`), 추가·고치기·지우기, 30개·마지막 질문·버리기 확인.
- B 마감 정하기: 만들기 4단계 줄(링크 시즌만)·관리 줄(공개일 아래), `DeadlineSheet`·`ChoiceCards`·`contribute-deadline.ts`. 모의 API는 마감을 시즌마다 저장하고 `PUT /seasons/{id}/contribute-closes-at`·생성 본문 키를 계약대로 받는다.
- C 계정 삭제: "지워지는 것"에 "내가 추가한 질문 중 답이 없는 것", 접힌 목록 "지워지지 않는 것"(항목 1·2·4, 초대장 항목은 없음).
- 관리 화면: `409 question_locked`는 시트에 한 줄을 내고 시즌을 다시 불러 잠긴 모양이 된다.

## 결정과 이유
- 반쯤 밀기는 스크롤 스냅이 아니라 포인터 이벤트(절반 폭에서 단추, 절반 줄 폭에서 실행). 타이머 없음.
- 욕설 거절 문장은 내가 둔 임시 문구다. content-writer가 정한다.
- 마감 요청은 공개 시각과 같으면 null로 보낸다.
- QA 반려 고침: 질문 목록 글을 로그아웃 모습·계정 바뀜·다른 시즌에 비움(`resetListDraft`), 보내는 중을 `ListDraft.busy`로 올려 늦은 응답이 새 글을 지우지 않게 함, 다른 줄 지울 때 더하기 칸 글 유지, 밀린 줄 밖 누르면 닫힘, 만들기에서 공개 시각과 같은 마감은 null로 저장, 요약을 다시 받을 때 공개 시각도 갱신, 열린 줄 Tab 순서 저장 → 접기 → 지우기.

## 남은 일
- 서버 타입은 합쳤다(29e6d259). 임시 단언은 걷어냈다.
- Playwright 인수 시험은 돌리지 않았다.

## 다음 시작점
`web/src/lib/features/season/DeadlineSheet.svelte`, `web/src/lib/features/season/QuestionList.svelte`
