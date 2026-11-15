# 진행 로그

> 최신이 위. 세션을 끝낼 때 맨 위에 핸드오프 노트를 추가한다. (`/handoff`)

---

## 2026-11-15 — 서버 기반 구현 (backend-dev, 브랜치 `feat/server-foundation`)

- **한 일**: `docs/architecture/server-foundation.md` 계약대로 `server/app/`(config, main, security/phone, sms, db, services/answers·accounts), Alembic 첫 마이그레이션, 단위 테스트 40개, Dockerfile, `.env.example`, `server/README.md`. 인수 테스트 164개는 수정 없이 전부 통과 (`git diff cb07b4f -- server/tests/acceptance/` 비어 있음). ruff, mypy strict, 마이그레이션 왕복 통과.
- **결정과 이유**
  - 공개 전 목록은 두 단계 조회: 본문 없는 목록(소유 여부는 SQL에서 계산) → 내 답이 있을 때만 `id IN (...) AND 소유 조건`으로 본문 조회. 남의 본문은 SQL 결과로도 오지 않는다.
  - 번호 암호문 형식에 버전 바이트를 둠 → ADR 초안 `docs/decisions/0006-phone-ciphertext-format.md` (대표 승인 대기).
  - 설정 검증 오류에 입력값(키) 숨김(`hide_input_in_errors`). 빈 문자열 `guest_token`은 식별자로 보지 않음.
  - 마이그레이션은 컨테이너 시작 때 돌리지 않는다 (배포 시 별도 Job 필요).
  - mypy: `explicit_package_bases`, `tests.acceptance.*` 한정 override (테스트 쪽 표기 때문, 테스트는 안 고침).
- **남은 일**: qa-reviewer 검수와 뮤테이션 테스트, Docker 이미지 실제 빌드 확인(이 환경엔 Docker 데몬 없음), 배포용 마이그레이션 Job 설계, ADR 0006 승인.
- **막힌 것**: 없음. 솔라피 실제 발송 구현은 비용 설정이라 대표 승인 전까지 손대지 않음.
- **다음 시작점**: `server/app/services/answers.py`, `server/tests/unit/test_services_internals.py`, `docs/decisions/0006-phone-ciphertext-format.md`

---

## 2026-11-15 — 기술 스택 결정

- **한 일**: ADR 0002–0005 작성, `docs/architecture/overview.md` 갱신
- **결정**: FastAPI(0002), PostgreSQL(0003), API는 Cloud Run 서울 + Cloud SQL 서울, 웹은 Cloudflare(0004), 문자는 솔라피를 어댑터 뒤에(0005). BaaS 의존 없음.
- **남은 일**: `server/` 초기화 — uv 프로젝트, FastAPI 앱, 헬스체크, SQLAlchemy 모델 4개 + 첫 Alembic 마이그레이션, Docker Postgres 기반 pytest
- **막힌 것**: 없음 (GCP 프로젝트, 솔라피 발신번호 등록은 대표가 배포 전까지 준비)
- **다음 시작점**: `server/` 생성. backend-dev에게 브리핑해서 맡긴다.

## 2026-11-15 — 레포 초기 세팅

- **한 일**: 하네스 뼈대 생성 — `AGENTS.md`, `CLAUDE.md`, `docs/`(비전, MVP, 아키텍처, ADR), `features.json`, `.claude/`(에이전트 정의, 스킬, 설정)
- **결정**: 레포 구조와 문서 관리 방식 → `docs/decisions/0001-repo-and-docs-structure.md`
- **남은 일**: 기술 스택 확정(백엔드 프레임워크, DB, 호스팅, 문자 발송 업체) → ADR 0002–0004. 그다음 `web/`, `server/` 초기화.
- **막힌 것**: 없음
- **다음 시작점**: `docs/architecture/overview.md`의 "DB: 미정"부터. 스택 ADR 초안을 쓰고 대표 승인을 받는다.
