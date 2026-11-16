# 문서 지도와 관리 규칙

## 문서 목록

| 경로 | 내용 | 주인 |
|---|---|---|
| `product/vision.md` | 컨셉, 원칙, 왜 만드는가 | 대표 |
| `product/mvp.md` | MVP 범위, 이번엔 안 하는 것, 일정 | PM |
| `architecture/overview.md` | 시스템 구조, 인증, 데이터 모델, 플랫폼 로드맵 | backend-dev |
| `architecture/server-foundation.md` | 서버 기반 모듈 계약 (인수 테스트의 기준) | 대표 승인 |
| `architecture/contracts/` | 새 모듈·API 계약 (`_template.md`로 시작) | 대표 승인(동작 변경) / PM(명확화) |
| `design/` | 브랜드, 디자인 토큰, 화면 명세 | designer |
| `marketing/` | 채널, 모집 흐름, 게시 초안(`drafts/`) | marketer |
| `engineering/workflow.md` | 브랜치, 커밋, PR, 릴리즈, 린팅, 계약 변경 등급, 동시 작업, Context7 | PM |
| `engineering/testing.md` | 테스트 전략 | PM |
| `decisions/` | 결정 기록(ADR), 번호순 | 결정한 사람 |
| `../progress.md` | 진행 로그, 핸드오프 | 모든 에이전트 |
| `../features.json` | 기능 목록과 통과 여부 | PM(목록), qa-reviewer(통과) |

대표가 보는 기획 문서·보고서·작업 보드는 Notion에 있다. Notion에는 이 레포 문서로 가는 링크만 두고, 같은 내용을 두 곳에 쓰지 않는다.
레포 안의 문서가 에이전트에게는 단일 출처다.

## 관리 규칙

1. **코드와 문서는 같은 커밋에서 바뀐다.** API, 데이터 모델, 화면 흐름, 환경 변수가 바뀌면 관련 문서도 고친다. 문서가 안 바뀐 변경은 `qa-reviewer`가 반려한다.
2. **결정은 ADR로 남긴다.** 되돌리기 어렵거나 여러 곳에 영향을 주는 결정(라이브러리 선택, 데이터 구조, 인증 방식 등)은 `decisions/NNNN-제목.md`로 `_template.md`를 따라 쓴다. 결정을 바꿀 때는 원래 ADR을 지우지 않고 새 ADR에서 "대체함"으로 연결한다.
3. **문서는 짧게, 링크로 연결한다.** 같은 내용을 반복하지 않는다. 한 문서가 300줄을 넘으면 나눈다.
4. **사실만 쓴다.** 계획은 "예정", 결정은 "결정", 확인되지 않은 것은 "가정"이라고 표시한다.
5. **`progress.md`는 최신이 위.** 한 달이 지나면 오래된 항목은 `docs/archive/progress-YYYY-MM.md`로 옮긴다.

## 작업 브리핑 양식 (전문가에게 일을 맡길 때)

```
목표: 무엇을, 왜
입력: 읽을 파일/문서 경로
범위: 건드릴 파일, 건드리면 안 되는 것
완료 기준: 어떤 테스트/확인이 통과하면 끝인가
보고 형식: 한 일 / 결정한 것 / 남은 것 / 막힌 것
```
