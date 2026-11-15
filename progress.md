# 진행 로그

> 최신이 위. 세션을 끝낼 때 맨 위에 핸드오프 노트를 추가한다. (`/handoff`)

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
