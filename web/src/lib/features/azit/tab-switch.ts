// 아지트 탭 되돌리기 설정(#489, PM 결정 12-17). 이 파일은 아무것도 import하지 않는다.
// true: 아래 탭 넷(아지트·다이어리·시즌·더보기), `/azit`, 첫 책장 장면, 기념품 도착 장면, 지우기 확인 창의 기념품 줄(#513).
// false(대비책, flows 11 "대비책"): 아래 탭 셋(다이어리·시즌·더보기), `/azit`는 `/`로 바뀜, 장면 없음, 기념품 줄 없음(`GET /me/azit`도 부르지 않음),
// 내 닉네임으로 연 `/azit/{내 닉네임}`은 `/diary`.
// 탭 목록(routes/app-tabs.ts), `/azit` 라우트, 두 장면, 확인 창 줄, 내 닉네임 이동이 모두 이 값 하나만 본다.
// 인수 테스트(tests/acceptance/azit-tab 등)가 이 값을 import해서 기대값을 고른다. 구현을 마쳤으므로 12/25 기본은 true(넷).
export const AZIT_TAB_ON: boolean = true;
