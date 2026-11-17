> 독자: 사람(대표)과 에이전트(designer, frontend-dev). 상태: 초안 (대표 선택 대기).

# 디자인 레퍼런스

- 조사일: 2026-11-17. designer가 웹 검색으로 모았다.
- 규칙: 원리만 가져온다. 레이아웃, 로고, 일러스트, 캐릭터를 베끼지 않는다. 퍼블릭 도메인 그림이라도 이미지 파일을 레포에 넣지 않는다.
- "확인"은 출처 글에서 읽은 것이다. "가정"은 출처에서 확인하지 못한 것이다.
- 각 시안 문서의 "참고" 줄은 아래 번호(R1…)를 가리킨다.

## 1. 같은 구조의 서비스 (질문·글 → 걸기 → 정해진 날 공개)

| 번호 | 이름 | 출처 | 가져올 점 | 피할 점 |
|---|---|---|---|---|
| R1 | 내 트리를 꾸며줘 (colormytree.me, 2021) | [경향신문 2021-12-23](https://khan.co.kr/article/202112231756011) | 확인: 트리 주인이 링크를 공유하고, 친구가 장식과 메시지를 하나씩 단다. 메시지는 크리스마스에 주인에게 공개된다. → 링크 하나로 참여, 트리=틀, 정한 날 공개. | 확인: 운영자가 누적 사용자·메시지 수(수천만 건)를 내세웠다. 가정: 트리마다 받은 개수가 보여 친구끼리 개수를 견준다. → 우리는 개수를 크게 쓰지 않고, 남의 트리와 비교하는 화면을 두지 않는다. 트리 주인만 읽는 구조도 우리(함께 읽기)와 다르다. |
| R2 | Slowly (느린 편지) | [Slowly 도움말](https://help.slowly.app/hc/en-us/articles/115001740772-What-is-Slowly) | 확인: 거리에 따라 편지가 늦게 도착한다. 기다림 자체가 기능이다. 우표가 편지의 겉모습을 만든다. | 확인: 우표 모으기 기능이 있다. → 모으기·수집 개수는 보상이 회고의 이유가 되게 한다. 우리는 우표를 장식으로만 쓴다. |
| R3 | FutureMe (미래의 나에게 편지) | [Webiano 리뷰](https://webiano.digital/futureme-is-a-time-capsule-with-better-timing/) | 확인: 쓰기 칸이 화면 대부분을 차지한다. 빈칸 앞에서 멈춘 사람을 위한 "Inspire me!" 버튼이 있다. 도착 날짜를 고른다. → 답 쓰기 화면은 쓰기 칸을 크게, 질문 다시 뽑기 버튼을 둔다. | 확인: 공개 편지 보관함에 좋아요·댓글이 있다. → 반응 수를 보여 주지 않는다. |
| R4 | Dispo (다음 날 아침 9시 현상) | [UX Collective](https://uxdesign.cc/dispo-and-the-delight-of-delayed-gratification-8f884fb128c6) | 확인: 찍은 사진이 다음 날 9시에 "현상"된다. 기다림이 기대를 키운다. → 공개일을 "현상"·"도착"처럼 정해진 순간으로 연출한다. | 확인: 기다림이 사용자를 다시 오게 만드는 장치로 쓰였다. → 우리는 공개일까지 재방문을 재촉하는 알림·장치를 두지 않는다. 공개 알림 한 번만 보낸다. |
| R5 | Gudak Cam (3일 현상 필름 카메라 앱) | [Digital Camera World](https://www.digitalcameraworld.com/news/this-app-makes-you-wait-three-days-for-pictures-to-develop) | 확인: 24장 한 롤, 3일 뒤 현상, 그 전에는 볼 수 없다. → 공개 전에는 본문을 볼 수 없다는 규칙을 필름 은유로 납득시킨다. | 확인: 24장 제한과 1시간 대기가 있다. → 남은 장수처럼 "몇 개 남았다"를 세는 표시를 두지 않는다. |

## 2. 회고·저널링의 질문 화면, 타이머 쓰기

| 번호 | 이름 | 출처 | 가져올 점 | 피할 점 |
|---|---|---|---|---|
| R6 | Day One 오늘의 질문 | [Day One 도움말](https://dayoneapp.com/?p=2108) | 확인: 질문 하나를 보여 주고 "Answer"로 바로 쓴다. Android에 "Shuffle"(다른 질문) 버튼이 있다. 오늘의 질문을 닫을 수 있다. → 질문 뽑기 = 한 장씩, 다시 뽑기, 건너뛰기 가능. | 가정: 저널 앱 일반에 연속 기록(streak) 표시가 흔하다. → 우리는 쓰지 않는다. |
| R7 | The Most Dangerous Writing App (반면교사) | [The Next Web 2016](https://thenextweb.com/news/this-writing-app-will-delete-your-work-if-you-stop-typing) | 확인: 타이핑을 멈추면 쓴 글이 지워진다. → 시간 제한이 사람을 몰아붙이는 방식. 우리 3분 쓰기의 반대 예다. | 시간 끝 = 벌. 빨간 경고, 지우기, 실패 표시를 하나도 가져오지 않는다. 우리는 시간이 끝나도 계속 쓸 수 있다. |
| R8 | Write or Die (반면교사) | [The Mary Sue](https://themarysue.com/?p=7753) | 확인: 목표 분량을 못 채우면 불이익을 준다. → 목표량·남은 분량 표시는 진행 막대와 같다는 근거. | 목표 분량, 남은 시간 붉은 숫자, 불이익을 쓰지 않는다. |

## 3. 레트로 질감 (엽서·우표·소인·필름)

| 번호 | 이름 | 출처 | 가져올 점 | 피할 점 |
|---|---|---|---|---|
| R9 | Smithsonian 국립우편박물관 "Things that marked the mail" | [postalmuseum.si.edu](https://postalmuseum.si.edu/exhibition/oddly-interesting/things-that-marked-the-mail) | 확인: 우표는 요금을 냈다는 표시, 소인은 우편이 접수되어 다시 쓸 수 없다는 표시다. → 소인 = "걸렸다(접수됨)" 표시. 우표 = 시즌 제목과 공개일을 담는 틀. | 실존 국가 우표 도안, 우정 기관 마크를 따라 하지 않는다. |
| R10 | Dispo·Gudak의 필름 은유 (R4, R5) | 위 출처 | 필름 스프로킷 띠, 현상 전 어두운 프레임, 빛샘. → 시안 B와 공개일 장면. | 실존 필름 브랜드(포장 색·로고)를 따라 하지 않는다. |
| R11 | Linda Hall Library, Bayer 『Uranometria』(1603) 동판 | [Linda Hall 전시](https://www.lindahall.org/experience/digital-exhibitions/out-of-this-world/09-bayer-s-uranometria-and-its-legacy-1603-1705/) | 확인: 동판 인쇄(engraving), 정밀한 격자, 별 옆 그리스 문자. → 가는 동판 선, 해칭 그림자를 엽서 질감에도 쓴다. | 아래 R12 참조. |

## 4. 하늘 화면 (천문도, 밤하늘)

| 번호 | 이름 | 출처 | 가져올 점 | 피할 점 |
|---|---|---|---|---|
| R12 | Bayer 『Uranometria』(1603) | R11과 같음 | 확인: 격자 위에 별 위치를 읽게 한다. 문자는 밝은 별부터 붙였다. → 천문도 시안의 좌표 격자, 가는 테두리, 작은 라벨. | 확인: 밝은 별부터 순서를 매겼다. → 밝기·순서로 별을 구분하지 않는다. 우리 점은 모두 같은 크기다. |
| R13 | Hevelius 『Firmamentum Sobiescianum』(1690) | [OU Libraries 전시](https://galileo.ou.edu/exhibits/firmament-king-sobiesci-or-map-heavens) | 가정: 별자리 인물을 동판 선화로 그렸다. → 시즌 이름 띠, 장식 테두리의 선 굵기. | 인물·동물 그림을 그대로 옮기지 않는다. |
| R14 | 천상열차분야지도 각석 (1395) | [다음뉴스 2023-01-02](https://v.daum.net/v/20230102130300678), [이투데이](https://www.etoday.co.kr/news/view/2206683) | 확인: 검은 돌에 별자리와 별 1467개를 새겼다. 국립고궁박물관은 돌이 어두워 빛을 비춰 보여 준다. → 두 시안을 잇는 원형 천문도 구도, "어두운 바탕 위의 새긴 선". | 별 개수가 많을수록 장엄해 보이는 구도. → 점이 적은 사람의 하늘도 비어 보이지 않게, 원 구도는 점 수와 상관없이 같은 크기로 그린다. |
| R15 | Figures in the Sky (Nadieh Bremer) | [visualcinnamon](https://figuresinthesky.visualcinnamon.com/) | 확인: 문화권마다 별자리 선에 다른 색을 준다. → 시즌마다 선·점의 색을 다르게(다양함이 예쁘게). | 확인: 별 크기가 밝기를 뜻한다. → 크기 인코딩을 쓰지 않는다. |
| R16 | Eleanor Lutz, The Western Constellations | [Tabletop Whale](https://tabletopwhale.com/2019/07/15/the-western-constellations.html) | 확인: 어두운 바탕에 은은한 빛 번짐, 파랑·금색 선. 하단 삽화는 별을 모두 같은 크기의 햇살 모양으로 그려 모양이 드러나게 했다. → 밤하늘 시안: 같은 크기 점 + 빛 번짐. | 확인: 글은 CC BY-NC-ND 4.0이다. → 그림·배치를 가져오지 않는다. 원리만 참고한다. |
| R17 | d3-celestial | [GitHub](https://github.com/ofrohn/d3-celestial) | 하늘 화면을 웹에서 그리는 구현 참고(투영, 선 그리기). | 가정: 라이선스를 확인하지 않았다. 쓰기 전에 frontend-dev가 확인한다. 실제 별 데이터는 쓰지 않는다(우리 점은 답이다). |

## 5. 오브제 틀 (제너러티브·파라메트릭)

| 번호 | 이름 | 출처 | 가져올 점 | 피할 점 |
|---|---|---|---|---|
| R18 | Visit Nordkyn 아이덴티티 (Neue) | [neue.no](https://neue.no/work/visit-nordkyn/) | 확인: 로고가 실시간 바람·기온 자료에 따라 바뀐다. → 틀은 고정, 시즌 값(색·무늬·제목·공개일)만 바뀌는 규칙. | 자료가 모양을 크게 바꾸면 톤이 흔들린다. → 바뀌는 값은 토큰 목록 안에서만 고른다. |
| R19 | Gieseke 외, "Organized Order in Ornamentation" (2017) | [Eurographics 디지털 도서관](https://diglib.eg.org/handle/10.2312/cae2017a04) | 확인: 정해진 영역을 장식 요소로 절차적으로 채우는 연구. → 실루엣 안을 무늬로 채우는 규칙. | 규칙이 복잡하면 frontend-dev가 구현하기 어렵다. → 무늬는 SVG `pattern` 몇 종으로 한정한다. |
| R20 | Poisson-disc 표본 추출 (Jason Davies, Mike Bostock) | [Jason Davies](https://jasondavies.com/poisson-disc), [Observable](https://observablehq.com/@mbostock/bridsons-algorithm) | 점 사이 최소 거리를 지키며 자연스럽게 흩뿌린다. → 답 카드가 걸리는 자리: 격자·빈 슬롯 없이, 늘어나면 틈에 채워진다. | 완전 무작위는 장식이 겹친다. 균일 격자는 빈칸처럼 보인다. 둘 다 쓰지 않는다. |

## 레퍼런스에서 얻은 것

1. 같은 구조의 서비스(R1)는 "링크 하나 + 정한 날 공개"가 통한다는 것을 보여 준다. 동시에 개수가 자랑거리가 되는 위험도 보여 준다. 우리는 개수를 작은 글씨로만 쓴다.
2. 기다림은 기능이 될 수 있다(R2, R4, R5). 다만 재방문 장치, 수집, 남은 장수 표시는 가져오지 않는다.
3. 시간 제한 쓰기의 유명한 예(R7, R8)는 벌을 준다. 3분 쓰기는 그 반대로 설계한다: 시간이 끝나도 글이 남고, 계속 쓸 수 있다.
4. 천문도·별지도는 거의 모두 별 크기로 밝기를 나타낸다(R12, R15, R16). 우리는 이 관습을 일부러 버린다. 점은 같은 크기, 다양함은 색과 모양으로 나타낸다.
5. 틀 고정 + 값 교체(R18)와 간격 유지 흩뿌림(R20)이 오브제 틀의 두 축이다.
