# 2026-12-22 #667 릴리즈 PR 머지로 배포 시작

## 한 일
- `release.yml`: release-please 단계에 `id: release`, job 출력 `release_created`. `deploy` job을 더해 출력이 `'true'`일 때 `uses: ./.github/workflows/deploy.yml`로 부른다. 부르는 job에 `permissions: contents: read, id-token: write`.
- `deploy.yml`: `on`에 `workflow_call` 추가, `release: published` 제거, `workflow_dispatch` 유지.
- `docs/ops/deploy.md`: "이미 레포에 있는 것"과 10단계 5번을 맞추고 승인 대기를 적음.

## 결정과 이유
- 근거(Context7, GitHub 문서·release-please-action v5 README): `GITHUB_TOKEN`으로 만든 릴리즈는 새 워크플로를 시작하지 않는다. `release_created`는 루트 컴포넌트 출력이다. 불린 워크플로는 부르는 job의 `GITHUB_TOKEN` 권한을 낮출 수만 있어서 `id-token: write`를 부르는 job에 줘야 한다. 비밀이 없어 `secrets: inherit`는 필요 없다. `vars`는 같은 저장소 값이다.
- WIF 조건은 `repository`와 `environment == 'production'`뿐이라 바꿀 것이 없다.
- `release: published`를 뺐다: 나중에 PAT로 바꿔도 배포가 두 번 돌지 않는다. 손 배포는 `workflow_dispatch`.
- concurrency `deploy-production`은 deploy.yml에만 있어 부르는 쪽과 겹치지 않는다.

## 검사
- yaml 파싱, `npx @action-validator/cli`(release.yml, deploy.yml) 통과. actionlint는 없음. `ci-steps.test.ts`는 이 두 파일을 보지 않음(web 의존성 미설치로 실행 안 함). 실제 배포 안 함.

## 남은 일
- 다음 릴리즈 PR 머지 때 Deploy가 승인 대기로 뜨는지 확인(대표). 안 뜨면 부르는 job 권한·환경 설정을 본다.
- 대표 GitHub 설정: Environments `production`에 필수 리뷰어가 있는지 확인(deploy.md 9단계).

## 다음 시작점
`.github/workflows/release.yml`, `docs/ops/deploy.md` 10단계 5번

## QA (2026-12-22, qa-reviewer)
- 판정: 통과.
- release-please-action v5 문서(Context7 `_autodocs/configuration.md`): 루트 경로 `.` 릴리즈가 생기면 `release_created`가 `true`다. 릴리즈가 없는 push에서는 출력이 비어 `== 'true'`가 거짓이 되고 `deploy` job은 skipped다.
- 권한: 부르는 job(`contents: read`, `id-token: write`)과 deploy.yml 최상위 권한이 같다. deploy.yml에는 job별 permissions가 없고 `secrets.*`도 없다. 그래서 `secrets: inherit`는 필요 없다.
- 실행 기록(`gh run list`): v0.7.0 릴리즈 뒤 Deploy는 `workflow_dispatch` 한 번만 돌았다. `release` 이벤트로 돈 기록은 없다. 노트와 deploy.md의 "0.7.0에서 확인"이 맞다.
- WIF 조건(`repository`, `environment`)은 불린 워크플로에서도 OIDC 토큰에 그대로 들어간다. 바꿀 것이 없다.
- `release: published`를 말하는 다른 문서는 없다(`git grep`). `workflow.md` "릴리즈"의 "릴리즈가 생기면 배포 워크플로가 배포한다"는 지금도 맞다.
- 정적 검사: 두 파일 yaml 파싱 통과. actionlint가 설치되어 있지 않아 건너뛰었다. `ci-steps.test.ts`는 `ci.yml`만 읽는다.
- 권고(반려 아님): 대표가 GitHub 화면에서 릴리즈를 손으로 만들면 이제 배포가 돌지 않는다. 그때는 Run workflow로 배포한다.
