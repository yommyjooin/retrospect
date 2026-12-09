// https://svelte.dev/docs/kit/types#app.d.ts
/// <reference types="msw/vite/client" />
declare global {
	namespace App {
		// interface Error {}
		/**
		 * shallow routing 상태(web-client.md 1-2: 시트는 경로가 아니라 기록 하나).
		 * sheet: 시트 열림(web-client-parts.md 1-2 SheetState). writer: 종이 글쓰기(질문). login: 남길 때 로그인 시트(#89).
		 * login.purpose 'create': 웹 첫 주소 "새 시즌 만들기"의 로그인 시트(#171). sheet.id 'invite': 시즌 주인 초대 시트(#171).
		 * confirm: 글쓰기 위 나만 보기 확인 시트(#168).
		 * flip: 공개 후 넘겨보기 자리(#201 ①: 그 사람·그 질문의 답. 넘겨보기 화면은 ②).
		 */
		interface PageState {
			sheet?: { id: string; size: 'base' | 'full' };
			writer?: { questionId: string };
			login?: { start: 'intro' | 'nickname'; purpose?: 'create' };
			confirm?: 'private';
			flip?: { mode: 'person' | 'question'; target: string };
		}
	}
	interface ImportMetaEnv {
		readonly VITE_API_BASE_URL?: string;
		readonly VITE_MOCK_API?: string;
		/** '1'일 때만 데모 경로(/demo/* 부품, /dev/* 장면)를 빌드에 넣는다. 그 빌드는 build-demo/에 나온다. 운영 빌드에는 두지 않는다(frontend.md 5절). */
		readonly VITE_DEMO_ROUTES?: string;
	}
}

export {};
