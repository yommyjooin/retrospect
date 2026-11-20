# 프론트 규칙: 구조, API 연결, 화면

> 독자: 에이전트(frontend-dev, designer, qa-reviewer, PM). 상태: 확정 (2026-11-19, ADR 0008). `web/`에 코드가 생기기 전에 정한 규칙이다. 첫 구현에서 맞지 않는 점이 나오면 이 문서를 먼저 고친다.

## 1. 구조

```
web/src/
  routes/               # URL별 페이지. 데이터 불러오기와 조립만 한다
  lib/
    features/
      auth/             # 인증번호 입력, 세션
      season/           # 시즌 만들기, 내 시즌
      answer/           # 답 쓰기, 트리, 공개일 화면
      account/          # 닉네임, 계정 삭제
    ui/                 # 디자인 시스템: 버튼, 카드, 오브제 틀 (designer 산출물)
    api/                # 서버 API 클라이언트와 자동 생성 타입
```

- 기능 폴더는 서버 계약 하나와 맞춘다(`contracts/auth.md` ↔ `features/auth/`).
- 기능끼리는 상대 기능 폴더의 `index.ts`가 내보낸 것만 쓴다.
- `routes/`에 업무 규칙을 두지 않는다. `ui/`는 기능을 모른다.
- 오브제(트리, 케이크 등)는 `ui/`에서 "틀 + 시즌 정보(색, 제목, 공개일, 무늬) 조합"으로 그린다(`docs/product/vision.md` 오브제 그림 방향). 기능 코드는 오브제 종류를 분기하지 않는다.

## 2. API 연결

- 서버 OpenAPI(`/openapi.json`)에서 TypeScript 타입을 생성한다(`openapi-typescript`). 생성 파일은 손으로 고치지 않는다.
- 서버 응답 모양이 바뀌면 타입을 다시 생성하고, 깨지는 화면을 같은 PR에서 고친다. CI에서 "생성 결과가 커밋된 것과 같은가"를 검사한다.
- 세션 토큰은 SvelteKit 서버(`hooks.server.ts`)가 httpOnly 쿠키에 두고, 서버 API에는 `Authorization: Bearer`로 보낸다. 브라우저 JS가 토큰을 읽지 않는다(`docs/product/requirements/auth.md`).
- 오류는 서버의 `{"error": "<코드>"}`를 코드별 화면 문구로 바꾼다. 문구는 `features/<기능>/messages.ts`에 모은다.

## 3. 화면 원칙

- 공개일 전 다른 사람의 답 본문은 서버가 주지 않는다. 화면이 가리는 것에 기대지 않는다.
- 점수, 연속 기록, 달성 표시, 빈칸·진행 막대를 만들지 않는다.
- 시각은 서버가 UTC로 주고, 화면은 한국 시간으로 보여준다.
- 휴대폰 화면이 기준이다. 접근성: 색만으로 뜻을 전하지 않는다, 버튼 크기 44px 이상, 이미지에 대체 텍스트.
- 개인정보(번호)는 입력 화면 밖에서 보여주지 않는다. 보여줄 때는 서버가 준 가린 번호만.

## 4. 테스트

- 기능별 컴포넌트 테스트(Vitest)와 주요 흐름 E2E(Playwright): 인증 → 닉네임 → 답 걸기 → 공개일에 열기.
- 인수 테스트는 `web/tests/acceptance/`, test-designer가 계약과 화면 명세로 먼저 쓴다(`docs/engineering/testing.md`).
