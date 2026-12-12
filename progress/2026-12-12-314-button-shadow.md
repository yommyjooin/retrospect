# #314 버튼 그림자를 면이 정함, 머리 남기기 알약

## 한 일
- `ui/global.css`: `.surface-theme`·`.on-scene`(굵은 그림자, 3px 눌림), `.surface-paper`(없음, 2px 눌림)가 `--btn-shadow` 계열 변수를 정함.
- `ui/button.css`: `button.btn.primary`가 변수를 씀(그림자, 눌림, `.pressed`). 화면 10곳의 `.btn.primary` box-shadow 줄을 지움. `RevealEnd`는 `on-scene`.
- `PaperWriter` 머리 "남기기": 보이는 알약 36px, 버튼 48px, 그림자 없음, 오른쪽 바깥 20px, 머리 높이 56.

## 결정과 이유
- 변수를 면 컨테이너가 정하는 방식: 이미 있는 면 클래스를 재사용해 새 개념이 없다.
- 시즌 만들기(`CreateSeason`)는 코드상 종이 면(`surface-paper`)이라 "다음"에 그림자가 없다. system.md 3절은 어두운 테마 바탕이라 그림자를 두라고 한다. 화면 바탕이 종이라 바꾸지 않았다.

## 남은 일
- 위 CreateSeason 면 불일치를 PM이 정한다.

## 다음 시작점
- web/src/lib/ui/global.css
