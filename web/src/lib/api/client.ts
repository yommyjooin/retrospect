// 서버 API 클라이언트(web-client-auth.md 4절). 모든 요청은 여기서 나간다. fetch는 lib/api에서만 쓴다.
// - 모든 요청: cache: 'no-store'(브라우저 HTTP 캐시에 답 본문이 남지 않게).
// - 웹: credentials: 'include'(세션은 API 쿠키, D-1). Authorization을 붙이지 않는다.
//   모든 요청에 X-Client: web(계약 auth "웹 세션", web-client-auth.md 5-2 4). 서버는 이 헤더로 웹 요청을 알아
//   로그인 때 쿠키를 주고 본문 token을 빼며, 쿠키로 하는 쓰기 요청에 이 헤더가 없으면 403 forbidden이다.
// - 앱: credentials: 'omit' + Authorization: Bearer(D-2). 토큰 읽기 함수는 features/auth가 platform.session에서 넘긴다.
// 이 파일은 토큰을 저장하지 않는다. 응답 본문의 token도 읽지 않는다.
import { carriesAccount } from './account';
import type { paths } from './schema';

/** 플랫폼마다 다른 요청 방식. platform.session의 값을 features/auth.startSession()이 넘긴다. */
export interface SessionTransport {
	readonly credentials: 'include' | 'omit';
	/** `X-Client` 헤더 값. 웹은 'web'(값 정확히), 앱은 null(웹 요청이 아니다, 헤더를 붙이지 않는다). */
	readonly client: 'web' | null;
	/** 앱만: `Bearer <token>`을 돌려준다. 웹은 늘 null이다. */
	authorization(): Promise<string | null>;
}

export type ApiPath = keyof paths;
export type ApiMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export interface ApiResponse {
	readonly status: number;
	readonly ok: boolean;
	readonly headers: Headers;
	/** JSON 본문. 서버 OpenAPI에 응답 스키마가 생기기 전까지 unknown이다. 변환 함수(answers.ts 등)가 좁힌다. */
	readonly data: unknown;
}

export interface RequestOptions {
	/** 경로 틀의 {이름} 자리에 넣을 값. encodeURIComponent로 넣는다. */
	readonly params?: Readonly<Record<string, string>>;
	readonly query?: Readonly<Record<string, string | number | undefined>>;
	readonly body?: unknown;
	readonly signal?: AbortSignal;
	/**
	 * `X-Account`에 실을 계정 id(#755). `send()`가 부른 때의 값을 채워 넘긴다. 로그인이 필요한 쓰기에만 싣는다(`carriesAccount`).
	 * null·없음이면 싣지 않는다. 이 파일은 값을 읽지 않는다: 요청이 나가는 때가 아니라 누른 때의 값이어야 해서다
	 */
	readonly account?: string | null;
}

export interface ApiClient {
	request(method: ApiMethod, path: ApiPath, options?: RequestOptions): Promise<ApiResponse>;
}

export interface ApiClientOptions {
	readonly baseUrl: string;
	readonly transport: SessionTransport;
	/** 테스트가 가짜 fetch를 넣는다. */
	readonly fetch?: typeof globalThis.fetch;
}

export function buildUrl(baseUrl: string, path: string, options: RequestOptions = {}): string {
	const filled = path.replace(/\{(\w+)\}/g, (_, name: string) => {
		const value = options.params?.[name];
		if (value === undefined) throw new Error(`missing path param: ${name}`);
		return encodeURIComponent(value);
	});
	const url = new URL(filled, baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`);
	for (const [k, v] of Object.entries(options.query ?? {})) {
		if (v !== undefined) url.searchParams.set(k, String(v));
	}
	return url.toString();
}

export function createApiClient({ baseUrl, transport, fetch: f }: ApiClientOptions): ApiClient {
	// 부를 때마다 전역 fetch를 찾는다(모의 API가 나중에 fetch를 바꿔도 따른다).
	const doFetch: typeof globalThis.fetch = f ?? ((input, init) => globalThis.fetch(input, init));
	return {
		async request(method, path, options = {}) {
			const headers = new Headers({ Accept: 'application/json' });
			if (options.body !== undefined) headers.set('Content-Type', 'application/json');
			if (transport.client !== null) headers.set('X-Client', transport.client);
			if (typeof options.account === 'string' && carriesAccount(method, path)) headers.set('X-Account', options.account);
			const auth = await transport.authorization();
			if (auth !== null) headers.set('Authorization', auth);
			const res = await doFetch(buildUrl(baseUrl, path.replace(/^\//, ''), options), {
				method,
				headers,
				body: options.body === undefined ? undefined : JSON.stringify(options.body),
				credentials: transport.credentials,
				cache: 'no-store',
				signal: options.signal
			});
			const text = await res.text();
			let data: unknown = null;
			if (text !== '') {
				try {
					data = JSON.parse(text);
				} catch {
					data = null;
				}
			}
			return { status: res.status, ok: res.ok, headers: res.headers, data };
		}
	};
}
