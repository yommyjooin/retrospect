# #312 픽셀 글꼴 하위 집합 빠진 글자

## 한 일
- `web/scripts/galmuri-chars.txt`에 "공개 완료 예정 돼요 준비 중" 추가, `static/fonts/galmuri14-stamp.woff` 다시 만듦.
- 규칙 테스트 `web/tests/rules/pixel-font-chars.test.ts`: woff cmap을 읽어 픽셀 글꼴 문구(messages 모듈에서 가져옴)의 글자가 모두 있는지 검사.
- `docs/architecture/web-client-ui.md` 1-2에 테스트 한 줄.

## 결정과 이유
- 빠졌던 글자: 완·료(공개 완료), 예(공개 예정), 돼(공개일에 공개돼요), 그 밖에 "준비 중"의 빠진 글자. 문구는 바꾸지 않음.
- "함께한 N명" 팻말은 이 코드에 픽셀 글꼴로 없다. `--t-pixel` 쓰는 곳 6곳: YardTop .chip, AnswerFlip .own·.pmark, ManageSeason .me, CreateSeason .c-open·.stamp.

## 남은 일
- 새 픽셀 글꼴 자리를 더하면 테스트의 `pixelTexts`에 더한다(CSS 사용처를 자동으로 찾지는 않는다).

## 다음 시작점
- web/tests/rules/pixel-font-chars.test.ts
