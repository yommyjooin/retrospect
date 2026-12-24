// 링크 미리보기(#737 안 B): 모든 웹 주소의 HTML 머리에 같은 정적 og 태그. 크롤러처럼 스크립트 없이 HTML 응답만 읽는다.
// 명세: docs/design/flows/invite-card-737.md "링크 미리보기" 표, 시험 문장 T20·N8. 문구 docs/content/737-invite-card-copy.md (4) 추천안.
// og:image는 운영 주소(https://retrospect.dogu.im/…)라 시험에서는 같은 경로를 이 미리보기 서버에서 받는다.
import { expect, test, type APIRequestContext } from '@playwright/test';

const OG_TITLE = '질문에 답을 남기고, 함께 돌아봐요';
const SITE = 'https://retrospect.dogu.im/';
const INVITE_PATH = '/i/ABCD-EFGH';

/** <meta property|name="key" content="…"> 값들(속성 순서와 따옴표에 상관없이) */
function metaTags(html: string): Map<string, string[]> {
	const out = new Map<string, string[]>();
	const head = html.split(/<\/head>/i)[0] ?? html;
	for (const m of head.matchAll(/<meta\b[^>]*>/gi)) {
		const tag = m[0];
		const key = /\b(?:property|name)\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1];
		const content = /\bcontent\s*=\s*"([^"]*)"|\bcontent\s*=\s*'([^']*)'/i.exec(tag);
		if (!key || !content) continue;
		const value = (content[1] ?? content[2] ?? '')
			.replace(/&amp;/g, '&')
			.replace(/&quot;/g, '"')
			.replace(/&#39;/g, "'")
			.replace(/&lt;/g, '<')
			.replace(/&gt;/g, '>');
		out.set(key, [...(out.get(key) ?? []), value]);
	}
	return out;
}

async function tagsOf(request: APIRequestContext, path: string): Promise<Map<string, string[]>> {
	const res = await request.get(path, {
		headers: { accept: 'text/html', 'user-agent': 'facebookexternalhit/1.1' }
	});
	expect(res.status(), path).toBe(200);
	expect(res.headers()['content-type'] ?? '', path).toMatch(/text\/html/);
	return metaTags(await res.text());
}

const one = (tags: Map<string, string[]>, key: string): string => {
	const v = tags.get(key) ?? [];
	expect(v, key).toHaveLength(1);
	return v[0] ?? '';
};

/** PNG 머리(IHDR)의 가로세로 */
function pngSize(buf: Buffer): [number, number] {
	expect([...buf.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
	return [buf.readUInt32BE(16), buf.readUInt32BE(20)];
}

test.describe('link preview tags (T20, N8)', () => {
	test('invite_address_html_has_og_title_description_image_and_site_name', async ({ request }) => {
		const tags = await tagsOf(request, INVITE_PATH);
		expect(one(tags, 'og:title')).toBe(OG_TITLE);
		expect(one(tags, 'og:description').trim()).not.toBe('');
		expect(one(tags, 'og:site_name')).toBe('Retrospect');
		expect(one(tags, 'og:type')).toBe('website');
		expect(one(tags, 'og:image')).toMatch(/^https:\/\//);
		expect(one(tags, 'og:image').startsWith(SITE)).toBe(true);
		expect(one(tags, 'og:image:alt').trim()).not.toBe('');
		// og:url은 넣지 않는다
		expect(tags.has('og:url')).toBe(false);
	});

	test('og_image_is_a_versioned_png_that_answers_200_with_its_declared_size', async ({ request }) => {
		const tags = await tagsOf(request, INVITE_PATH);
		const image = new URL(one(tags, 'og:image'));
		// 그림을 바꾸면 새 이름(판 표시, 예 og-invite-v1.png)
		expect(image.pathname).toMatch(/v\d+\.png$/);
		const res = await request.get(image.pathname);
		expect(res.status()).toBe(200);
		expect(res.headers()['content-type'] ?? '').toMatch(/^image\/png/);
		const [w, h] = pngSize(await res.body());
		expect([w, h]).toEqual([1200, 630]);
		expect(one(tags, 'og:image:width')).toBe(String(w));
		expect(one(tags, 'og:image:height')).toBe(String(h));
	});

	test('every_web_address_gets_the_same_preview_tags', async ({ request }) => {
		const invite = await tagsOf(request, INVITE_PATH);
		for (const path of ['/', '/seasons', '/i/7K3M-Q9TD']) {
			const other = await tagsOf(request, path);
			for (const key of ['og:title', 'og:description', 'og:image', 'og:site_name']) {
				expect(other.get(key), `${path} ${key}`).toEqual(invite.get(key));
			}
		}
	});

	test('og_values_carry_no_season_title_nickname_or_invite_code', async ({ request }) => {
		const tags = await tagsOf(request, INVITE_PATH);
		const og = [...tags.entries()].filter(([k]) => k.startsWith('og:') || k.startsWith('twitter:'));
		expect(og.length).toBeGreaterThan(0);
		for (const [key, values] of og) {
			for (const v of values) {
				for (const bad of ['ABCD-EFGH', 'ABCDEFGH', 'ABCD', '우리들의 크리스마스', '솔방울', '님이 초대했어요']) {
					expect(v, `${key}`).not.toContain(bad);
				}
			}
		}
	});
});
