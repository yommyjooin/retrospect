# 0002. 백엔드: Python + FastAPI

- 상태: 결정
- 날짜: 2026-11-15
- 결정한 사람: 대표

## 맥락

웹과 나중의 스토어 앱이 같은 API를 쓴다. 코드는 에이전트가 쓰더라도 리뷰와 승인은 대표가 한다. 특정 BaaS(Supabase 등)에 의존하지 않는다.

## 선택지

1. Python + FastAPI — 대표가 가장 익숙함, OpenAPI 자동 생성, 비동기
2. Node(TypeScript) — 웹과 같은 언어, 리뷰 부담은 더 큼
3. BaaS(Supabase 등) — 빠르지만 의존성이 생기고, 게스트 병합·공개일 같은 핵심 로직이 DB 규칙/함수로 흩어짐 → 제외

## 결정

Python 3.12 + FastAPI.

- 패키지/실행: `uv`
- 스키마/검증: Pydantic v2
- DB 접근: SQLAlchemy 2.0 (async) + asyncpg, 마이그레이션은 Alembic
- 테스트: pytest, 로컬/CI는 Docker Postgres에 대해 실제로 실행
- OpenAPI 명세에서 웹용 TypeScript 클라이언트를 생성해 계약을 맞춘다

## 결과

- 서버는 평범한 CPython 컨테이너 하나. 어떤 호스팅에도 그대로 올라간다.
- 핵심 규칙(공개일 전 본문 비노출, 게스트 병합, 번호 암호화)은 서버 코드의 서비스 계층에 모이고 테스트로 고정한다.
