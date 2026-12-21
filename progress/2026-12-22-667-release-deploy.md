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
