# 2026-12-15 #420 QA (PM 세션)

- **한 일**: qa-reviewer 1회차 반려 → 고침 → 2회차 통과. db-reviewer 구현 뒤 검토(3c) 승인(S6·S7 Seq Scan 없음).
- **반려 사유(1회차)**: 서버 docstring을 바꾸고 웹 API 타입 스냅샷(`openapi.json`, `schema.d.ts`)을 다시 만들지 않아 CI "API 타입 최신 확인"이 실패할 상태. 고침: e62b718(서버 옛 주석), df2ba17(스냅샷 재생성, 다이어리 주석, 마당 미리 판정이 보이는 질문의 답만 셈), e8b98a2(flows 4곳·요구사항 문서, planner).
- **QA 결과**: 인수 테스트 diff 비어 있음. server ruff·format·mypy·lint-imports·alembic check·왕복, pytest 9217 통과(흔들림 1: `test_client_reports_internals` 시간 검사, 따로 158 통과). web check·lint·vitest 808, 바꾼 쪽 e2e 1391 통과(흔들림 1: `flow-02/private.e2e.ts`, 따로 90/90). 뮤테이션 6개 모두 잡힘. 409 본문에 남의 정보 없음, 계정 삭제 막히지 않음. features.json `shared-participant` passes true.
- **남은 일**: PR 머지(대표 승인). 배포 전 운영 DB SQL(아래 절). 후속 이슈: `design/current/diary-more.md` 옛 문장(designer), 혼자 시즌 "나만 보기 없음" 웹 인수 테스트, `flow-03/read-sheet.e2e.ts:209` 부하 때 시간 초과.
- **다음 시작점**: PR의 CI 결과.

# 2026-12-15 #420 계약 → 테스트 → 구현 (PM 세션, QA 전)

- **한 일**: `/feature` 1–3단계.
  - 계약 34곳 ac1b3ba(answers·seasons·reveal-job·diary, overview·frontend.md). PM 공용 74ec50e(용어집 참여자·함께한 사람·보이는 답·마지막 보이는 답·함께하지 않은 사람·시즌 탭, `mobile-a4.md` 12-15 절, roadmap 6a 끝남, features.json `shared-participant` passes false).
  - 인수 테스트: server 8c5d9d6(틀린 구현 4개 모두 잡힘), web 0ef4694·433a3c1(flow-03 공유 가짜 API 새 기준)·5fc8299·2ea4190(링크 시즌 주인).
  - 구현: server 506a6f5(S1–S7, 마이그레이션·인덱스 없음, pytest 9218 통과 + serial 13), web 1d9ddf3·3d98e02(W1–W8, W2 포함). CI 목록 11e172b·f5479c0.
  - db-reviewer: 설계 승인(인덱스·잠금·마이그레이션 필요 없음). 구현 뒤 검토는 아래 QA 절에 보탠다.
- **결정**:
  - 대표: #420 댓글, `mobile-a4.md` "12-15 대표 결정 (#420 …)".
  - PM 판단: 거절 토스트 P13 = content-writer 추천 A "이 답은 바꿀 수 없어요. 이 시즌에 보이는 답이 하나는 있어야 해요." 원문 "바꿀 수 없다고 띄워야"를 지키고 공개 전후 모두 맞다. P12는 공용 문장 그대로(배포 전 데이터에만 있는 상태라 따로 두지 않음).
  - PM 판단: 링크 시즌 주인도 웹 미리 판정에 든다(12-10 결정 9, 테스트 2ea4190).
- **남은 일**:
  - QA(qa-reviewer) → 초안 PR(Closes #420), `acceptance-change` 라벨(PM).
  - 배포 전 운영 DB에서 아래 SQL을 읽기 전용으로 돌려 수를 대표에게 보고(P10). 0이 아니면 대표에게 묻는다.
  - 후속(별도 이슈): `design/current/diary-more.md` 79·115·144줄의 없어진 문장 "함께한 사람에서도 빠져요"(designer). `shared-participant.md` P12·P13·W5에 정한 문장 기록(planner). 혼자 시즌 "나만 보기 없음" 웹 인수 테스트 없음(flow-04 가짜 API). `flow-03/read-sheet.e2e.ts:209`는 부하 때 30초 한도에 걸릴 수 있다(CI에서 흔들리면 `test.slow()`).
- **막힌 것**: 없다.
- **다음 시작점**: QA 결과, 그다음 PR 본문 "설계" 칸에 `/private/tmp/claude-501/s/877899079319/scratchpad/420-design-memo.md`와 EXPLAIN 요약.

배포 전 확인 SQL(db-reviewer 판, 읽기 전용):

```sql
BEGIN READ ONLY; SET LOCAL statement_timeout = '30s';
SELECT
  count(*) FILTER (WHERE NOT is_owner AND visibility <> 'private') AS list_and_participants,
  count(DISTINCT user_id) FILTER (WHERE NOT is_owner AND visibility <> 'private') AS accounts,
  count(*) FILTER (WHERE roster_fixed_at IS NULL) AS roster_unfixed,
  count(*) FILTER (WHERE roster_fixed_at IS NULL AND is_owner) AS roster_unfixed_owner
FROM (
  SELECT q.season_id, a.user_id, s.visibility, s.roster_fixed_at,
         (s.owner_user_id IS NOT DISTINCT FROM a.user_id) AS is_owner
  FROM answers a JOIN questions q ON q.id = a.question_id JOIN seasons s ON s.id = q.season_id
  WHERE s.deleted_at IS NULL
  GROUP BY q.season_id, a.user_id, s.visibility, s.roster_fixed_at, s.owner_user_id
  HAVING NOT bool_or(NOT a.is_private AND q.state = 'visible')
) t;
COMMIT;
```

# 2026-12-15 #420 PM 핸드오프 (계약 단계 전)

- **한 일**: `/feature` 0–0.5단계. 이슈 #420, 브랜치 `feat/420-shared-participant`(작업 폴더 `../retrospect-420`), planner 요구사항 v2 + flows 반영(3d01f16, 93b8409). 계약·코드는 아직 그대로다.
- **결정**: 대표 결정 원문은 #420 댓글과 `shared-participant.md` 머리 표. 12-15 "지우기도 막음." → 공개 전에도 마지막 보이는 답의 나만 보기·지우기 거절(계정 삭제는 막지 않음). "나머지는 확인완료." → planner 판단 P13(거절 문장 하나), P14(대상), P15(계정 삭제), P7·P10(이전 데이터) 대표 확인. 아래 "막힌 것"의 지우기 해석은 풀렸다.
- **남은 일**: 계약 34곳(부록 C, 동작 변경 등급, 대표 승인은 위 결정으로 받음) → test-designer(부록 A-4 T1–T10) → backend-dev 설계 메모(DB 쿼리 바뀜 → db-reviewer) → 구현(S1–S7, W1·W4–W7) → content-writer 문장(P12·P13) → QA. PM 공용 파일: glossary "함께한 사람"·"참여자"·"함께하지 않은 사람"·"시즌 탭", roadmap 6a C-40 끝남(#257), `mobile-a4.md` 12-15 결정 절, features.json 항목. 배포 전 운영 DB 나만 보는 답만 있는 계정 × 시즌 수(P10).
- **막힌 것**: 없다.
- **다음 시작점**: `docs/product/requirements/shared-participant.md` 부록 C를 보며 `docs/architecture/contracts/answers.md`(14, 25–28, 35, 151–187, 282, 359–373, 401, 419, 478–487)부터 계약을 고친다.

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
