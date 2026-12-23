# 2026-12-23 #691 조각 A 버튼·그림자·시트 높이 (frontend-dev)

## 한 일
- 1단계(5c59d370): `tokens.css`·`design/current/a4-base.css` `--shadow` 2px, `--shadow-press: none`, `--btn-h-fixed` 52·`--btn-h-in` 48·`--btn-h`. `global.css` 눌림 두 면 2px. `Sheet`·`ConfirmWindow`가 `--btn-h`를 48로 바꿔 안의 단추가 같이 바뀐다. `button.css` 보조 버튼 높이 토큰, 모든 `.btn` 눌림 2px.
- 2단계: 카드·칩·세그먼트·입력칸·프로필 얼굴·배지 그림자 지움, 떠 있는 것은 `var(--shadow)`, 눌림 2px, 확인 시트들 `size="fit"`, 로그인 시트 입력 단계는 시트 안 48(QA 반려 뒤 52 덮어쓰기를 지움).
- CI 목록에 button-rules 세 파일(`ci.yml`, `ci-steps.test.ts`).

## 결정
- 단추 높이는 토큰을 나누고 시트·창 루트가 `--btn-h`를 덮는다(화면마다 48을 박지 않는다).
- 고른 카드는 쉴 때 2px 내려앉아 있어 누르면 2배.

## 남은 일 / 막힌 것
- 키보드·달력 시트(이름·공개일·질문 편집·닉네임·얼굴)는 높이 예외 그대로.
- 다른 폴더 e2e 넓은 회귀는 PR CI.

## QA 반려 (12-23, PM 판단)
- 입력칸 높이는 대표가 정한 적이 없어 system.md 8-1대로 56: 토큰 `--input-h`를 두고 Field·MaskedInput·NameField·BoxedInput·BubbleSheet 입력이 쓴다.
- LoginSheet `.steps.input` 52 덮어쓰기 지움. `SeasonHead` 그림자는 `var(--shadow)`.
- QA(12-23 qa-reviewer 2차): 통과. 입력칸 56(--input-h) 확인(390 측정·스크린샷), 인수 시험 불변(89c768ab..HEAD), lint·check·vitest 1229 통과, e2e(button-rules·azit-bubble/shadow·create-polish·my-answer/sheet-height·flow-01) 724 통과. 권고 반영: Sheet --btn-h 줄 주석을 사실대로.
