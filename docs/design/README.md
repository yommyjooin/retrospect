# 디자인

> 독자: 사람과 에이전트. 상태: 초안 (대표 선택 대기). 이슈 #21(로드맵 5) 산출물.

designer 에이전트가 관리한다(`.claude/agents/designer.md`). 이름 후보는 marketer가 만든다.
서비스 이름은 미정이다. 시안은 "Retrospect(가칭)"을 쓰고, 이름 자리는 파일마다 한 곳에서 바꾼다.

## 문서

| 경로 | 한 줄 설명 |
|---|---|
| `references.md` | 세 방향 무드보드(실제 이미지를 보고 정리). 0절 "피할 것": 첫 시안이 AI처럼 보인 조합. |
| `naming.md` | 이름·태그라인·사용자 호칭·공개일 화면 이름 후보 (marketer). |
| `directions/a-cyworld.md` + `.html` | 방향 A 싸이월드·문방구 뉴트로: 하늘 바인더, 색 탭, 픽셀 방 트리, 깅엄 속지. |
| `directions/b-riso.md` + `.html` | 방향 B 리소그래프 진: 잉크 2도+검정, 판 어긋남, 망점. 잉크 1안/2안 전환. |
| `directions/c-retro-pc.md` + `.html` | 방향 C 레트로 컴퓨터·파티 초대장: PC통신 파란 화면, 청록 바탕화면, OS 창. |
| `mobile-a4.md` | a4: a3 폰 사용성 + 시즌 색 바탕·손맛·움직임. 싸이월드 요소 기준, 가칭 이름(아지트·시즌 마당). |
| `directions/a4-base.css` | a4 공통 CSS(전나무·밤 테마). |
| `directions/a4-participant.*` · `a4-season.*` · `a4-home.*` · `a4-sky.*` | a4 화면 68장(기능 1–24). 시안 위 버튼으로 테마 전환. |
| `mobile-cyworld.md` | A 싸이월드 폰 규칙(a3): 틀 없이 화면 전체, 48px 터치, 전체 화면 글쓰기, 표준 하단 탭, 하늘은 부드러운 밤하늘. a2의 폰 규칙을 대체. |
| `directions/a3-base.css` | a3 공통 CSS. 모든 a3 시안이 그대로 붙여 쓴다. |
| `directions/a3-participant.*` | A 폰 참여자(기능 1–11, 27장). |
| `directions/a3-season.*` | A 폰 시즌 주인·시즌 홈피(기능 13–18, 15장). |
| `directions/a3-home.*` | A 폰 내 홈피·설정(기능 19–21, 23–24, 16장). |
| `directions/a3-sky.*` | A 폰 하늘·점 잇기(기능 22, 8장). |
| `ia-cyworld.md` | A 싸이월드 방향: 기능 24개 목록, 기념품 규칙, 내비게이션(폰은 하단 인덱스 탭). |
| `directions/a2-participant.*` | A 참여자 화면(기능 1–12, 28장): 초대~공개일~기념품, 로그인, 하단 탭 vs 오른쪽 탭 비교. |
| `directions/a2-season.*` | A 시즌 주인·시즌 홈피(기능 13–18, 15장). |
| `directions/a2-home.*` | A 내 홈피·하늘·설정(기능 19–24, 14장). |
| `directions/d-picture-diary.*` | D 그림일기(레트로): 그림 칸 + 줄 칸, 크레파스, 날씨 칸 = 기분. |
| `directions/e-feature-phone.*` | E 피처폰·문자(레트로): LCD, 소프트키, 키패드, "새 문자가 도착했습니다". |
| `directions/f-scrapbook.*` | F 다꾸 스크랩북: 6공 바인더, 마스킹테이프, 콜라주. |
| `directions/g-brutalist.*` | G 브루탈리스트: 화면 폭을 채우는 글씨, 1px 격자, 강조색 하나. |
| `directions/h-objects.*` | H 감정 오브젝트(세련): 검정 바탕, 광택 도형, 이탤릭 세리프 한 단어. |
| `directions/i-exhibition.*` | I 전시 도록(세련): 여백 + 진노랑 면, 작품 캡션, 설치 중/개막. |
| `directions/j-aura.*` | J 빛의 오라(세련): 밤 바탕, 번진 빛, 공개일에 또렷해짐. |
| `directions/k-device.*` | K 기기(세련): 점 글씨, 알루미늄 회색 + 빨강, 녹음/재생. |
| `directions/l-still-life.*` | L 박물관 정물(세련): 전통색 무대, 좌대 위 오브제, 보자기 보따리. |
| `directions/m-film-title.*` | M 영화 타이틀(세련): 원색 타이틀 카드, 자막, 엔딩 크레딧. |

대표 반응(2026-11-17): A~C 중 A가 낫다. 각 방향은 같은 화면 5개를 그린다: 초대 랜딩, 답 쓰기, 트리(공개 전), 공개일 한 통 열기, 내 회고 한 장.

## 대체된 것

- 첫 시안(브랜드 A/B/C, 토큰, 화면 명세 5개, 하늘, 오브제 틀)은 대표가 반려했다(2026-11-17, "AI가 만든 것처럼 보임"). `docs/archive/design-v1/`로 옮겼다. 화면 흐름(3탭 흐름, 3분 쓰기 규칙, 오브제 틀의 레이어·자리 규칙)은 방향이 정해진 뒤 다시 쓸 때 참고한다.

## 아직 없는 것 (예정)

- 방향 선택 뒤: 토큰, 화면 명세(상태별), 로그인 화면, 하늘 시안, 오브제 틀을 고른 방향으로 다시 쓴다.
- 로고: 이름이 정해진 뒤.
