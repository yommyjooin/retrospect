> 독자: frontend-dev(구현), qa-reviewer, PM. 작성: test-designer(이슈 #437), 2026-12-16. 상태: 구현됨(c700257, QA 통과 12-16). 구현 전에는 chromium-390에서 10개 중 6개가 실패했다.

# 인수 테스트: 종이 글쓰기 뒤 화면 inert, 토스트는 inert 밖

이 폴더의 파일은 구현이 고치지 않는다. 테스트가 틀렸다고 생각하면 고치지 말고 보고한다(`docs/engineering/testing.md`).

명세: `docs/design/system.md` 6절 시트 "접근성" 줄(뒤 화면 `inert`), 이슈 #437 본문(토스트 영역은 `inert` 밖), `docs/design/flows/03-answer.md` 3절(빈 채로 남기기 토스트, 남기기 실패 띠, 남긴 뒤 토스트, 마지막 보이는 답 토스트), `docs/design/flows/11-azit-diary.md`(다이어리 카드에서 연 같은 글쓰기).

## 실행

| 명령(`web/`) | 하는 일 |
|---|---|
| `npx playwright test tests/acceptance/writer-inert --project=chromium-390` | 이 폴더 e2e |

## 테스트 방식

- 가짜 API는 `../flow-02/fake-api.ts`(마당)와 `../diary/fake-api.ts`(다이어리)를 그대로 쓴다. 셀렉터도 두 폴더의 `helpers.ts`를 쓴다.
- Playwright `getByRole`·`ariaSnapshot`은 `inert`를 숨김으로 보지 않는다(1.65.2에서 `<main inert>` 안 버튼을 찾는 것을 확인). 그래서 `a11y.ts`가 두 가지로 본다.
  - Chromium: CDP `Accessibility.getFullAXTree`. 무시되지 않은 노드의 이름에 그 글이 있는지 본다.
  - 모든 브라우저: 요소에 포커스를 줘 본다. 받지 못하면 브라우저가 `inert`로 본다(속성 `inert`와 모달 `<dialog>` 바깥 모두). 토스트처럼 포커스를 받지 않는 요소는 잠깐 `tabindex="-1"`을 붙였다 되돌린다.
- 뒤 화면 요소: 마당은 "시즌 목록으로"·"트리: 질문 보기"·머리 "초대 링크 보내기", 질문 시트가 DOM에 남아 있으면 그 줄과 [질문] 칸. 다이어리는 아래 탭 "더보기"·"시즌", 다른 답의 ⋯.
- 틀렸다면 보일 증거: 토스트를 `inert` 안에 두면 "글쓰기를 연 채 뜬 토스트" 두 테스트가 "…가 inert 안에 있다"로 실패한다. 이 두 테스트는 같은 순간 뒤 화면이 `inert`인 것도 함께 본다.

## 파일과 명세

| 파일 | 덮는 명세 |
|---|---|
| `a11y.ts` | 접근성 트리 이름 목록(Chromium CDP), 브라우저 `inert` 판단(포커스) |
| `writer-inert.e2e.ts` | 마당: 열기 전 뒤 화면이 읽힘(반례), 글쓰기를 열면 뒤 화면이 트리에서 빠지고 포커스를 받지 않음·글쓰기 버튼은 읽힘·입력칸 포커스, 빈 채로 남기기 토스트가 `inert` 밖에서 읽힘 + 뒤 화면은 그대로 `inert`, 남기기 실패 띠가 읽힘, 남긴 뒤 "남겼어요"가 읽히고 마당이 돌아옴, 닫으면 남은 화면(시트나 마당)이 돌아옴. 다이어리: 열기 전 반례, 열면 아래 탭·⋯가 빠짐, 마지막 보이는 답 토스트가 `inert` 밖에서 읽힘 + 뒤 화면 `inert`, "고쳐 남겼어요"가 읽히고 다이어리가 돌아옴 |

## 변형 확인(폐기용 사본, 2026-12-16)

- 토스트까지 `inert`로 두는 구현(뒤 형제를 모두 `inert`): 열린 글쓰기 토스트 두 테스트만 실패.
- 토스트 영역(`toast-zone`)만 빼고 `inert`로 두는 구현: chromium-390 10개 모두 통과.

## 모호한 점

1. 마당 글쓰기가 열린 동안 질문 시트를 DOM에 남기는지 명세가 정하지 않는다(지금은 없앤다). 테스트는 남아 있으면 `inert`인지만 본다.
2. WebKit은 접근성 트리를 읽는 API가 없어 포커스 판단만 본다. 구현 뒤 로컬 webkit-390에서 이 폴더는 모두 통과했고(12-16 frontend-dev·QA), CI WebKit 목록(`ci.yml` web-e2e-webkit)에 넣었다.

## #691 acceptance-change (test-designer 12-22)

12-22 대표 "답화면 A1"(#691): 머리 [고치기]가 없고 글 칸을 눌러 고친다. 고칠 때 머리 알약은 바뀐 글이 생긴 뒤 "저장"(보이는 답도, Q3-691a B)이고, 바뀐 글 없이 닫기 ×·Esc·뒤로를 누르면 글쓰기가 닫힌다(Q3-691d A). 다이어리 ⋯ "고치기"로 연 글쓰기는 처음부터 "저장"이다(Q3-691c A). 이 폴더에서 바꾼 테스트와 앞 이름은 `../my-answer/README.md` "#691" 절 "acceptance-change" 표에 있다. 명세: `docs/design/flows/03-answer.md` "글 칸을 눌러 고치기".
