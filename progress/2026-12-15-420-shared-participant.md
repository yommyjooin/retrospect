# 2026-12-15 #420 함께한 사람 = 보이는 답이 하나 이상인 사람 (planner)

브랜치 `feat/420-shared-participant`, 작업 폴더 `retrospect-420`. 문서만 고쳤다. 계약·코드는 고치지 않았다.

## 한 일

- `docs/product/requirements/shared-participant.md` v2. 대표 답 반영(12-15: A, Q0-420a B, Q0-170e 확인, Q8-420b B). 분기표 2-1–2-4, planner 판단 P1–P16, 부딪침 C-420a–j, 부록 A(영향)·C(계약 바꿀 문장 34곳)·D(공용 문서 제안).
- flows 고침: `00-common-states.md`(0-1 함께한 사람·나만 보는 답만 있는 사람, 0-4 마지막 보이는 답, 0-5 공개 전 참여, 0-11 Q0-420a·Q8-420b 새 항목, Q0-6·Q0-169f·Q0-169h·Q0-170e 문장), `02`, `03`, `06`, `07`, `08`, `10`, `11`, `14`, `16`(16-A·16-B·16-C), `17`(C-420a–j).
- `docs/product/requirements/diary.md`: 마지막 보이는 답 절을 공개 전후로, 공개 전 확인 문장 추천을 거둠, 분기표·지우기 표.

## 결정과 이유

- 대표 결정(원문은 `shared-participant.md` 머리 표). 공개 전에도 마지막 보이는 답의 나만 보기·지우기 거절. 지우기는 대표가 고른 B 선택지 문장에서 따랐다(원문은 나만 보기만 말함). PM이 한 줄 확인을 받기를 권한다.
- planner 판단: 거절 범위는 공개 후와 같다(링크·주인 없는 시즌의 모든 계정, 닫힌 시즌 포함, 혼자·지운 시즌 제외, P14). 계정 삭제는 막지 않는다(P15). 토스트는 공개 전후 한 문장(P13). 나만 보는 답만 있는 사람은 배포 전 데이터에만 있고, 함께하지 않은 사람 + "내 답" 칩으로 다룬다(P7, P10).

## 남은 일

- PM: 계약 34곳(`shared-participant.md` 부록 C) `/feature`로. 용어집·`mobile-a4.md`·overview·web-client·frontend.md 제안(부록 D).
- PM: 배포 전 운영 DB에서 나만 보는 답만 있는 계정 × 시즌 수 확인(P10).
- test-designer: 부록 A-4 T1–T10. 나만 보는 답만 있는 계정은 행을 직접 넣어 준비.
- content-writer: 거절 토스트 한 문장(P13, 지금 `web/src/lib/features/diary/messages.ts:48`), 나만 보는 답만 있는 사람의 안내 문장(P12).
- backend-dev: S1–S7. frontend-dev: W1, W4–W7(W2·W3 낮음).

## 막힌 것

- 없다. 지우기 해석은 PM 확인 권함.

## 다음 시작점

- `docs/product/requirements/shared-participant.md` 부록 C, 부록 A-3·A-4.
