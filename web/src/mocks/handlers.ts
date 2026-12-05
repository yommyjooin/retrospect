// 모의 API(MSW). npm run dev가 서버 없이 돈다(VITE_MOCK_API=1, .env.development).
// 응답 모양은 계약 문서(docs/architecture/contracts/*.md)를 따른다. 화면 상태별 응답은 화면 이슈에서 더한다.
// 주소는 API 주소와 상관없이 경로로 맞춘다(*/경로).
import { http, HttpResponse } from 'msw/http';

export const handlers = [
	http.get('*/health', () => HttpResponse.json({ status: 'ok' })),
	// 로그인 전(web-client-auth.md 2-2: 401이면 로그인 전이다).
	http.get('*/auth/me', () => HttpResponse.json({ error: 'unauthorized' }, { status: 401 }))
];
