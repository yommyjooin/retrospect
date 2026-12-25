// 문서 제목(#219): "화면 이름 · 서비스 이름". 화면 읽기 프로그램은 화면 이동 뒤 이 제목을 읽는다(바뀐 부분이 앞이라 화면 이름이 먼저).
// 시즌 이름·닉네임·주소를 제목에 넣지 않는다(공유 화면·탭 목록에 보인다). 화면 이름은 용어집·흐름 명세의 이름(content-writer 확인 끝, 규칙은 system.md 9-7).
// 서비스 이름과 같은 값이 app.html의 기본 제목이다(스크립트 전 껍데기).

export const SERVICE_NAME = 'Retrospect';

export const screenNames = {
	/** `/` 처음 온 사람의 웹 첫 주소 화면(C-234c) */
	login: '로그인',
	/** 코드 화면: 로그인한 사람의 `/`와 처음 온 사람의 `/` 코드 화면 */
	home: '코드로 들어가기',
	/** `/i/{code}` 마당(불러오는 중 포함) */
	yard: '마당',
	/** `/i/{code}` 처음 불러오기 실패 */
	yardFailed: '마당을 불러오지 못했어요',
	/** 모르는 경로, 없는 초대 코드 */
	linkError: '이 링크로는 마당을 찾지 못했어요',
	/** `/seasons` 시즌 탭(#260). 아래 탭 글자와 같다 */
	seasons: '시즌',
	/** `/seasons/new` */
	seasonNew: '시즌 만들기',
	/** `/i/{code}/manage` */
	seasonManage: '시즌 관리',
	/** `/diary` 다이어리 */
	diary: '다이어리',
	/** `/azit` 내 아지트 탭(#489, 아래 탭 글자와 같다), `/azit/{닉네임}`·`/azit/{닉네임}/{코드}` 남의 아지트(#501). 닉네임은 제목에 넣지 않는다 */
	azit: '아지트',
	/** `/more` 더보기(#283). 아래 탭 글자와 같다 */
	more: '더보기',
	/** `/more/profile` 프로필 수정(#487, 얼굴 바꾸기와 닉네임 바꾸기를 합친 화면) */
	profileEdit: '프로필 수정',
	/** `/more/delete` */
	accountDelete: '계정 삭제',
	/** `/privacy` 개인정보 처리방침(#120). 누구나, 서버를 부르지 않는다 */
	privacy: '개인정보 처리방침',
	/** `/auth/kakao` 카카오에서 돌아온 뒤 기다림 */
	kakaoReturn: '카카오 로그인'
} as const;

export function pageTitle(screen: string): string {
	return `${screen} · ${SERVICE_NAME}`;
}
