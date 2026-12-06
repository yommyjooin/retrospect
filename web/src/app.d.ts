// https://svelte.dev/docs/kit/types#app.d.ts
/// <reference types="msw/vite/client" />
declare global {
	namespace App {
		// interface Error {}
		/** shallow routing 상태. 시트 열림(web-client-parts.md 1-2 SheetState). */
		interface PageState {
			sheet?: { id: string; size: 'base' | 'full' };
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
