// 모의 API(MSW). npm run dev가 서버 없이 돈다(VITE_MOCK_API=1, .env.development). 개발 서버 전용이다:
// 운영 빌드는 hooks.client.ts의 import.meta.env.DEV 조건이 이 파일을 묶지 않는다(tests/rules/build-output.test.ts).
// 응답 모양은 계약 문서(docs/architecture/contracts/*.md)를 따른다. 주소는 API 기본 주소(API_BASE_URL) + 경로다(apiUrl.ts). 같은 출처의 Vite 모듈 요청은 받지 않는다(#450).
//
// 이 파일은 기능별 핸들러를 모아 내보내기만 한다. 핸들러와 모의 상태 목록은 기능 파일 머리에 있다:
// auth.ts(로그인·인증번호·카카오), profile.ts(닉네임·아이콘 후보·/me), seasons.ts(초대·시즌·시즌 만들기·관리), answers.ts(답), comments.ts(한마디, #481),
// azit.ts(아지트 조회, #501), account.ts(계정 삭제, 카카오 계정의 다시 확인), reports.ts(클라이언트 보고), state.ts(공용 메모리 상태).
import { accountHandlers } from './account';
import { answerHandlers } from './answers';
import { authHandlers } from './auth';
import { authMethodsHandlers } from './auth-methods';
import { azitHandlers } from './azit';
import { commentHandlers } from './comments';
import { contributeHandlers } from './contribute';
import { profileHandlers } from './profile';
import { reportHandlers } from './reports';
import { seasonHandlers } from './seasons';
import { restoreCarried } from './state';

// 카카오에 다녀온 페이지면 넘겨 둔 모의 세션·state를 되살린다(#30)
restoreCarried();

export const handlers = [
	...authHandlers,
	...authMethodsHandlers,
	...profileHandlers,
	...seasonHandlers,
	...contributeHandlers,
	...answerHandlers,
	...commentHandlers,
	...azitHandlers,
	...accountHandlers,
	...reportHandlers
];
