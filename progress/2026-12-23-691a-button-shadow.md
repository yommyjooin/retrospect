# 2026-12-23 #691 조각 A 버튼·그림자·시트 높이 (frontend-dev)

## 한 일
- 1단계(5c59d370): `tokens.css`·`design/current/a4-base.css` `--shadow` 2px, `--shadow-press: none`, `--btn-h-fixed` 52·`--btn-h-in` 48·`--btn-h`. `global.css` 눌림 두 면 2px. `Sheet`·`ConfirmWindow`가 `--btn-h`를 48로 바꿔 안의 단추가 같이 바뀐다. `button.css` 보조 버튼 높이 토큰, 모든 `.btn` 눌림 2px.
- 2단계: 카드·칩·세그먼트·입력칸·프로필 얼굴·배지 그림자 지움, 떠 있는 것은 `var(--shadow)`, 눌림 2px, 확인 시트들 `size="fit"`, 로그인 입력 단계 52.
- CI 목록에 button-rules 세 파일(`ci.yml`, `ci-steps.test.ts`).

## 결정
- 단추 높이는 토큰을 나누고 시트·창 루트가 `--btn-h`를 덮는다(화면마다 48을 박지 않는다).
- 고른 카드는 쉴 때 2px 내려앉아 있어 누르면 2배.

## 남은 일 / 막힌 것
- 키보드·달력 시트(이름·공개일·질문 편집·닉네임·얼굴)는 높이 예외 그대로.
- 다른 폴더 e2e 넓은 회귀는 PR CI.
