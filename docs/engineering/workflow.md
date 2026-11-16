# 개발 워크플로: 브랜치, 커밋, PR, 릴리즈

## 브랜치

- `main`은 항상 배포 가능한 상태. 직접 push 금지, PR로만 머지. 머지는 대표가 한다.
- 브랜치 이름: `<type>/<짧은-설명>` — 예: `feat/season-create`, `fix/reveal-leak`, `docs/stack-adrs`
- 한 브랜치 = 한 작업. 300줄(테스트 제외)이 넘어가면 나눈다.

## 커밋 메시지 (Conventional Commits)

```
<type>(<scope>): <무엇을 바꿨는지, 명령형, 50자 이내>

<왜 바꿨는지. 무엇을 바꿨는지는 diff가 말해준다.>

<꼬리말: Refs #이슈, BREAKING CHANGE: ..., Co-Authored-By: ...>
```

- `type`: `feat` 기능 / `fix` 버그 / `docs` 문서 / `test` 테스트 / `refactor` 동작 변화 없는 구조 변경 / `perf` 성능 / `build` 빌드·의존성 / `ci` CI / `chore` 기타
- `scope`(선택): `server`, `web`, `db`, `auth`, `sms`, `docs`, `ci`
- 제목은 영어 또는 한국어, 한 PR 안에서는 하나로 통일.
- `feat`와 `fix`는 릴리즈 노트에 실린다. 사용자에게 의미 있는 문장으로 쓴다.
- 호환이 깨지는 변경은 `feat(server)!:`처럼 `!`를 붙이고 꼬리말에 `BREAKING CHANGE:`를 쓴다.
- 에이전트가 만든 커밋은 꼬리말에 `Co-Authored-By:`를 남긴다.
- 커밋 하나는 혼자서도 빌드와 테스트가 통과해야 한다.

검사: 로컬은 pre-commit의 `conventional-pre-commit` 훅, CI는 PR 제목 검사.
PR은 squash 머지하므로 **PR 제목이 최종 커밋 메시지**가 된다.

## PR

- 본문은 `.github/pull_request_template.md`를 채운다. 빈 칸 없이.
- 반드시 들어갈 것: 무엇을 왜, 관련 기능(`features.json` id)과 ADR, 테스트 방법과 결과, 문서 변경, 위험과 되돌리는 법.
- 리뷰 순서: CI 통과 → `qa-reviewer` 판정(PR 코멘트 또는 `progress.md`) → 대표 승인 → squash 머지.
- `server/tests/acceptance/`를 바꾸는 PR은 `acceptance-change` 라벨이 있어야 CI가 통과한다. 라벨은 대표만 붙인다. (아래 테스트 문서 참고)

## 릴리즈

- `main`에 머지되면 release-please가 다음 버전의 릴리즈 PR을 자동으로 만들고 갱신한다. (SemVer, `feat` → minor, `fix` → patch, `!` → major. 1.0 전에는 minor까지만)
- 릴리즈 PR을 대표가 머지하면 태그와 GitHub Release, `CHANGELOG.md`가 생긴다.
- 릴리즈가 생기면 배포 워크플로가 Cloud Run에 배포한다. (GCP 설정 전에는 건너뜀)
- 배포 실패 시: Cloud Run 이전 리비전으로 트래픽을 되돌린다. DB 마이그레이션은 되돌릴 수 있게(downgrade 포함) 작성한다.

## 린팅과 타입

- Python: `ruff check`(린트), `ruff format`(포맷), `mypy --strict`(타입). 설정은 `server/pyproject.toml`.
- 로컬: `pre-commit install` 후 커밋마다 자동 실행. CI에서도 같은 검사를 한다.
- 규칙을 끄는 `# noqa`, `# type: ignore`는 이유를 같은 줄에 쓴다.
