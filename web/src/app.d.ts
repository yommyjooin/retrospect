// https://svelte.dev/docs/kit/types#app.d.ts
/// <reference types="msw/vite/client" />
declare global {
	namespace App {
		// interface Error {}
		/**
		 * shallow routing 상태(web-client.md 1-2: 시트는 경로가 아니라 기록 하나).
		 * stack: 마당 위에 쌓인 층의 목록(sheet contribute flip writer edit login confirm reveal). 층 하나가 기록 한 칸이고 깊이와 되돌아갈 칸 수는 `features/yard/layers.ts`만 센다(#744). 모든 층이 persistState로 쌓여 새로고침 뒤에도 남는다. 없으면 옛 기록이다(`fromLegacy`).
		 * sheet: 시트 열림(web-client-parts.md 1-2 SheetState). writer: 종이 글쓰기(질문). login: 남길 때 로그인 시트(#89).
		 * code: `/`의 코드로 들어가기 화면(처음 온 사람이 웹 첫 주소에서 "코드로 들어가기"로 연다, #211). 'link-error': 링크 오류 화면이 바로 연 것이라 ←가 기록을 바꿔 넣는다(#277). login.start 'phone'·purpose 'login': 웹 첫 주소의 번호 로그인 시트(#211). purpose 'login'의 두 번째 입구: 마당 읽기 시트의 "이미 답을 남겼다면 로그인" 링크(start 'intro', 기록 {sheet, login}, #262).
		 * login.purpose 'create': 웹 첫 주소 "새 시즌 만들기"의 로그인 시트(#171). sheet.id 'invite': 시즌 주인 초대 시트(#171).
		 * writer.view: 'read' 내 답 읽기, 'edit' 내 답 고치기(#479), 없으면 새 답 쓰기. 읽기에서 글 칸을 눌러 연 입력칸은 기록을 만들지 않는다. 글이 처음 바뀌면(바뀐 글 있음) 기록 하나를 더 쌓는다(뒤로 가기 = 확인 시트, #691).
		 * confirm: 글쓰기 위 나만 보기 확인 시트(#168) 또는 고치기에서 나갈 때 확인 시트('discard', #479, 기록 하나), 불러온 고치기에서 보내기 전 바꿔 남기기 확인 시트('replace', #458), 임시 저장된 글 지우기 확인 시트('deleteTemp', #458), 내 답 읽기의 답 지우기 확인 창('deleteAnswer', #525, 다이어리와 같은 창).
		 * reveal: 공개일 연출 다시 보기(#282). 읽기 시트 위에 쌓인다(뒤로 가기 = 읽기 시트). 들어올 때 처음 보는 연출은 기록을 쌓지 않고, 처음 남긴 직후 연출은 reveal 하나만 쌓는다(sheet 없음, #411).
		 * yardFrom: 다이어리·남의 아지트 시즌 안 화면의 "마당 보기"로 연 마당의 들어온 곳(#544). 마당 ←가 그곳으로 돌아간다. 문서를 새로 불러오면 쓰지 않는다(features/yard entry.ts).
		 * manageFromYard: 마당이 연 시즌 관리 기록(#544). 관리 ←·닫기 뒤가 이 표시가 있을 때만 history.back()으로 마당 기록에 돌아간다(없으면 마당 주소로 goto). 새로 고침·주소로 연 관리에는 없다.
		 * contribute: 참여자 질문 목록(질문 보태기, #737). 질문 시트 위에 쌓인다(뒤로 가기 = 질문 시트). 공개 뒤에는 열지 않는다.
		 * answerPage: 시즌 안 화면(남의 아지트·다이어리)의 한 장 화면(#568). 기록 하나를 더하고 주소는 그대로다. 넘겨도 더하지 않는다.
		 * flip: 공개 후 넘겨보기(#201 ②). person: target = 닉네임, question: target = 질문 id + start = 처음 보일 답 id, mixed: 한 통씩 넘겨 읽기.
		 */
		interface PageState {
			stack?: ('sheet' | 'contribute' | 'flip' | 'writer' | 'edit' | 'login' | 'confirm' | 'reveal')[];
			sheet?: { id: string; size: 'base' | 'full' };
			/** depth: 옛 기록 읽기용(#744, 한 릴리스 뒤 지움). 새로 쓰지 않는다. 칸 수는 stack이 안다 */
			writer?: { questionId: string; view?: 'read' | 'edit'; answerId?: string; depth?: 1 | 2 };
			/** pushed: 이 시트가 `pushState`로 쌓은 칸이다(웹 첫 주소). 닫을 때 뒤로 가고, 아니면 상태만 지운다 */
			login?: { start: 'intro' | 'phone' | 'nickname'; purpose?: 'create' | 'login'; pushed?: true };
			code?: true | 'link-error';
			confirm?: 'private' | 'discard' | 'replace' | 'deleteTemp' | 'deleteAnswer';
			reveal?: true;
			yardFrom?: { kind: 'diary' } | { kind: 'azit'; nickname: string };
			manageFromYard?: true;
			contribute?: true;
			answerPage?: true;
			flip?: { mode: 'person' | 'question' | 'mixed'; target: string; start?: string };
		}
	}
	interface ImportMetaEnv {
		readonly VITE_API_BASE_URL?: string;
		readonly VITE_MOCK_API?: string;
		/** '1'일 때만 데모 경로(/demo/* 부품, /dev/* 장면)를 빌드에 넣는다. 그 빌드는 build-demo/에 나온다. 운영 빌드에는 두지 않는다(frontend.md 5절). */
		readonly VITE_DEMO_ROUTES?: string;
		/** Cloudflare Web Analytics 사이트 토큰(#671). 없으면 비콘을 싣지 않는다. 값은 저장소에 두지 않는다(빌드 때만 준다). */
		readonly VITE_CWA_TOKEN?: string;
	}
}

export {};
