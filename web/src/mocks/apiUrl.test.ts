// 모의 API 핸들러는 API 주소만 받는다. Vite 모듈 요청(/src/..., /node_modules/..., /@fs/...)은 받지 않는다(#450).
import { getResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { API_BASE_URL } from '#lib/api/index.js';
import { handlers } from './handlers';

const ORIGIN = 'http://localhost:5173';

// 핸들러가 받으면 모의 응답이 오고, 받지 않으면 undefined다.
async function handled(url: string): Promise<boolean> {
	return (await getResponse(handlers, new Request(url))) !== undefined;
}

describe('모의 API 주소', () => {
	it('Vite 모듈 요청 모양의 주소는 어떤 핸들러도 받지 않는다', async () => {
		const paths = [
			'/src/routes/seasons/+page.svelte',
			'/src/routes/i/[code]/manage/+page.svelte',
			'/node_modules/.vite/deps/seasons/x.js',
			'/@fs/Users/me/seasons/answers',
			'/src/lib/me/diary',
			'/src/routes/invites/abc/answers'
		];
		for (const p of paths) expect(await handled(`${ORIGIN}${p}`), p).toBe(false);
	});

	it('API 주소는 받는다', async () => {
		expect(await handled(`${API_BASE_URL}/seasons/abc`)).toBe(true);
		expect(await handled(`${API_BASE_URL}/me/diary`)).toBe(true);
		expect(await handled(`${API_BASE_URL}/invites/7K3M-Q9TD`)).toBe(true);
	});
});
