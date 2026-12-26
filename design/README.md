# design/ — 디자인 산출물

> 독자: 사람과 에이전트. 주인: designer. 결정·규칙 문서는 `docs/design/`에 있다.

이 폴더는 시안(HTML)과 디자인 도구만 담는다. 앱 코드(`web/`, `server/`)와 공용 문서는 여기서 고치지 않는다.

| 폴더 | 무엇 | 규칙 |
|---|---|---|
| `current/` | 지금 진행 중인 안(a4). 공통 CSS `a4-base.css` + 화면 묶음별 `.html`·`.md` | designer가 고친다. 고치면 `tools/check.py`를 돌린다 |
| `explorations/<날짜>-<주제>/` | 지난 탐색. 대표 반응은 `docs/design/README.md` | 읽기 전용. 고치지 않고 새 탐색은 새 폴더 |
| `objects/` | 시즌 오브제와 방 물건의 픽셀 그림 데이터(JSON) | 형식과 목록은 `objects/README.md`. 고치면 `tools/objects_check.py`를 돌린다 |
| `tools/` | 점검·스크린샷 도구 | 사람과 에이전트가 같은 명령으로 쓴다 |

## 시안 파일 규칙

- 자체 완결 HTML: 외부 CDN·글꼴 파일·이미지 없음. 공통 CSS는 `<style>` 맨 앞에 그대로 붙인다.
- 화면 하나 = `.phone` 요소(390×844). 테마는 `.phone`의 `theme-*` 클래스.
- 같은 이름의 `.md`: 첫 줄 독자·상태, 화면 목록, 원칙 점검, 대표가 고를 것.
- 스크린샷 PNG, 생성 스크립트, 글꼴은 커밋하지 않는다.
