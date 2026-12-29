# 테스트 전략: AI가 쓴 테스트를 믿을 수 있게

## 문제

같은 에이전트가 구현과 테스트를 함께 쓰면, 테스트는 "의도한 동작"이 아니라 "구현한 동작"을 확인하게 된다.
구현이 틀리면 테스트도 같은 방향으로 틀린다. 그래서 **AI가 쓴 테스트가 통과했다는 사실만으로는 완료가 아니다.**

## 방어선

### 1. 명세 → 테스트 → 구현 순서, 그리고 작성자 분리

- `test-designer`가 **구현을 보기 전에** 명세(`docs/`, `features.json`)만 보고 인수 테스트를 쓴다. 위치: `server/tests/acceptance/`.
- 예외: 버리는 사본에서 일부러 틀린 구현을 만들어 시험이 잡는지 볼 때는 구현을 읽는다(`/feature` 2, 3d). 기대는 명세 문장에서만 온다. 구현에 맞춰 바꾸지 않는다.
- 이 테스트는 처음엔 실패해야 한다. 실패를 확인하고 커밋한다 (`test(server): ...`).
- `backend-dev`는 이 테스트를 **수정하지 않고** 통과시킨다. 테스트가 틀렸다고 생각하면 고치지 말고 보고한다. 판단은 대표가 한다.
- CI가 강제한다: `server/tests/acceptance/`를 바꾸는 PR은 대표가 붙이는 `acceptance-change` 라벨 없이는 실패.
- 구현 세부를 위한 단위 테스트(`server/tests/unit/`)는 `backend-dev`가 자유롭게 쓴다.

### 2. 테스트를 테스트한다: 뮤테이션 테스트

- `mutmut`이 코드를 일부러 망가뜨린다 (`<`를 `<=`로, `True`를 `False`로 등). 테스트가 그걸 잡아내지 못하면 그 테스트는 아무것도 지키지 않는 것이다.
- 핵심 모듈(공개일 규칙, 번호 암호화)은 살아남은 뮤턴트를 0으로 만드는 것이 목표.
- 실행: 주 1회 CI(`mutation.yml`)와 `qa-reviewer` 검수 시.

### 3. 성질 기반 테스트

- 예시 몇 개가 아니라 "항상 참이어야 하는 성질"을 `hypothesis`로 수백 개의 입력에 대해 확인한다.
- 예: 어떤 번호든 `decrypt(encrypt(x)) == x`, 공개일 이전의 어떤 시각이든 본문은 `None`.

### 4. 진짜 DB로 테스트

- DB를 흉내 내는 mock은 쓰지 않는다. 테스트는 실제 PostgreSQL 16에 마이그레이션을 적용한 뒤 실행한다. (CI는 서비스 컨테이너, 로컬은 Docker 또는 로컬 Postgres)
- 마이그레이션은 `upgrade head` → `downgrade base` → `upgrade head`가 모두 성공해야 한다.
- 테스트는 병렬로 돌 수 있어야 한다(`pytest -n 2`, #148). 병렬 워커는 DB를 각자 따로 쓴다(`server/tests/conftest.py`가 `retrospect_test_gw0` 같은 DB를 만든다). 그래서 테스트끼리 순서나 DB 상태를 공유하지 않는다. 예외: 병렬에서 CPU를 나눠 쓰면 느려지는 무거운 파일은 `@pytest.mark.serial`(`pytestmark`)로 표시한다(지금 `test_icon_candidates.py`, #150·#235). 같은 표시를 CI와 로컬이 쓴다.
  - CI: 병렬 러너는 `-m "not serial"`, 직렬 러너는 `-m serial`.
  - 로컬 `-n`: 워커는 `serial` 테스트를 건너뛴다(사유가 `-ra` 요약에 나온다). 건너뛴 테스트는 `uv run pytest -m serial`(`-n` 없이)로 따로 돌린다. 커밋·PR 전에는 두 명령을 모두 돌린다.
  - 데이터 준비(COPY 38만 행)는 앱의 `statement_timeout`을 받지 않게 그 트랜잭션에서만 푼다. 앱 요청 경로의 시간 제한은 그대로다.
- 로컬에서는 `uv run pytest --testmon`으로 바뀐 코드에 걸린 테스트만 먼저 돌릴 수 있다(#154). 따로 띄운 alembic 프로세스, 데이터 파일, 환경 변수 변경은 놓칠 수 있으므로 커밋·PR 전에는 전체를 돌린다. CI는 testmon을 쓰지 않고 전체를 돈다. 사용법은 `server/README.md`.
- 많은 테스트가 같은 데이터를 읽는 파일은 테스트 세계를 파일(모듈)마다 한 번 공개 API로 만들고, 테스트마다 같은 DB의 사진 스키마에서 되돌린다(`tests/acceptance/support_snapshot.py`, #153). 되돌리기는 `TRUNCATE`와 같은 데이터 수준이고, 테이블·열은 DB 카탈로그로 찾는다. 되돌린 직후 모든 행과 시퀀스의 지문이 사진과 같은지 검사한다. 시계와 보낸 문자도 만든 직후로 맞추고 세계 객체는 테스트마다 복사한다. 세계 픽스처는 `db`·`auth_db`에 의존해 비우기보다 뒤에 돈다. 섞임이 의심되면 `RETROSPECT_WORLD_FRESH=1`로 테스트마다 새로 만드는 예전 방식과 비교한다.
- 뮤테이션 테스트(`mutmut`)는 DB 하나를 쓰므로 병렬 없이 돈다(`--max-children 1`).

### 5. 검수자는 만든 사람이 아니다

- `qa-reviewer`는 읽기 전용. 명세와 테스트를 대조해 **명세에 있는데 테스트가 없는 것**을 찾고, 엣지 케이스(경계 시각, 빈 값, 중복, 동시성)를 묻고, 뮤테이션 결과를 본다.
- 확증편향 체크: "이 테스트는 구현을 그대로 다시 적은 것인가, 명세를 확인하는 것인가?"

### 6. 사람이 보는 것

대표는 코드 전체가 아니라 아래만 보면 된다.
- 인수 테스트의 **테스트 이름 목록** — 이게 명세와 맞는가
- `qa-reviewer` 판정과 살아남은 뮤턴트
- PR 본문의 위험 항목

### 7. 화면 글이 정말 보이는지(웹 e2e)

Playwright `toBeVisible`은 요소 상자의 크기와 `visibility`만 본다. 조상의 overflow에 잘린 글과 다른 요소에 덮인 글도 통과한다(#260, #309). 장면(마당·연출) 위의 핵심 글은 `toBeVisible`에 더해 `expectReallyVisible`(`web/tests/acceptance/visible.ts`)로 본다. 이 도우미는 글 줄 위의 점이 뷰포트 안인지, 잘라 내는 조상 안인지 본다. 그 점에서 `elementFromPoint`가 그 요소를 돌려주는지도 본다. clip-path로 잘린 글은 잡힌다. 한계: `pointer-events: none`인 덮개는 보지 못한다. 글자 색(`color: transparent`, 배경과 같은 색)과 `filter`·mask는 보지 않는다. 대비는 axe `color-contrast`로 따로 본다.

## 테스트 종류와 위치

| 종류 | 위치 | 작성자 | 수정 권한 |
|---|---|---|---|
| 인수(명세) | `server/tests/acceptance/` | test-designer | 대표 승인 필요 |
| 웹 인수(명세) | `web/tests/acceptance/` | test-designer | test-designer만(구현 에이전트는 고치지 않음) |
| 단위 | `server/tests/unit/` | backend-dev | 자유 |
| 웹 단위·화면 | `web/src/**/*.test.ts`, `web/tests/e2e/`, `web/tests/rules/` | frontend-dev | 자유 |
| 성질 기반 | 두 곳 모두 가능 | 둘 다 | 위치 규칙 따름 |

## 실행

```bash
cd server
export TEST_DATABASE_URL=postgresql+asyncpg://postgres@localhost:5432/retrospect_test
uv run pytest                     # 전체
uv run pytest tests/acceptance    # 인수 테스트만
uv run mutmut run --max-children 1   # 뮤테이션 (느림, DB 공유라 병렬 금지)
```

로컬 WebKit e2e(`--project=webkit-390`)는 Mac 화면이 잠기면 click이 모두 "intercepts pointer events"로 실패한다(#582). 이 실패는 판정 근거로 쓰지 않는다. WebKit 결과는 CI WebKit 샤드로 본다.

커버리지는 참고 지표다. 목표치를 채우려고 의미 없는 테스트를 쓰지 않는다.
