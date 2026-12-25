// #730: 모의 API(MSW, npm run dev 데모)에서 참여해 공개된 시즌의 도착 장면("기념품이 도착했어요")을 본 계정이 /azit에 가면
// 시작 카드가 없고 그 기념품이 목록에 있다. 명세: docs/design/flows/11-azit-diary.md "12/25 아지트 탭 화면"(화면 상태 이름: 목록 없음 =
// 받은 기념품도 곧 올 기념품도 없다, 시작하기는 목록 없음 칸에만), "받은 기념품" = 공개가 지난 시즌으로 받은 것(기념품 셈 ①),
// 08 Q8-1(도착 장면은 공개 후 마당에서 참여자에게). 계약 azits.md GET /me/azit(MyKeepsake), seasons GET /seasons(JoinedSeasonItem),
// answers GET /invites/{code}/summary(viewer.is_participant).
//
// Playwright 빌드(npm run build → preview)에는 MSW가 들어가지 않는다(vite.config.ts "모의 API worker는 개발 서버에서만").
// 그래서 화면 대신 화면이 읽는 모의 응답으로 본다: 시작 카드는 GET /me/azit keepsakes가 빈 목록일 때만 나온다(../azit-tab/start-cards.e2e.ts),
// 기념품 목록은 그 keepsakes다. 모의 내부 함수에 기대지 않고 응답만 본다. 방식: ../azit-tab/mock-azit-states.test.ts와 같다.
import { setupServer } from 'msw/node';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApiClient } from '#lib/api/index.js';
import { handlers } from '../../../src/mocks/handlers';

const server = setupServer(...handlers);
beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterAll(() => server.close());

type Req = (
	method: string,
	path: string,
	o?: { params?: Record<string, string>; body?: unknown }
) => Promise<{ status: number; data: unknown }>;

function client(): Req {
	const api = createApiClient({
		baseUrl: 'http://localhost:8080',
		transport: { credentials: 'include', client: 'web', authorization: () => Promise.resolve(null) }
	});
	return api.request.bind(api) as unknown as Req;
}

interface MyKeepsake {
	object_type: string;
	year: number;
	state: string;
	reveal_at: string | null;
	sole_answer_id: string | null;
}
interface SeasonItem {
	invite_code: string;
	title: string;
	reveal_at: string;
	is_owner: boolean;
	object_type?: string;
}

/** 계약 "기념품 해": reveal_at을 Asia/Seoul로 바꾼 날짜의 해 */
const seoulYear = (iso: string) => new Date(Date.parse(iso) + 9 * 3_600_000).getUTCFullYear();

async function login(request: Req, phone: string): Promise<void> {
	const res = await request('POST', '/auth/otp/verify', { body: { phone, code: '123456' } });
	expect(res.status, `${phone} 로그인`).toBe(200);
}

/** 공개가 지났고(지금 ≥ reveal_at) 내가 참여자인(viewer.is_participant) 남의 시즌: 도착 장면을 보는 시즌 */
async function revealedJoined(request: Req): Promise<SeasonItem[]> {
	const items: SeasonItem[] = [];
	let cursor: string | null = null;
	for (let page = 0; page < 20; page += 1) {
		const res = await request('GET', cursor ? `/seasons?cursor=${encodeURIComponent(cursor)}` : '/seasons');
		expect(res.status).toBe(200);
		const body = res.data as { seasons: SeasonItem[]; next_cursor: string | null };
		items.push(...body.seasons);
		cursor = body.next_cursor;
		if (!cursor) break;
	}
	const out: SeasonItem[] = [];
	for (const it of items) {
		if (it.is_owner) continue;
		if (Date.parse(it.reveal_at) > Date.now()) continue;
		const s = await request('GET', '/invites/{code}/summary', { params: { code: it.invite_code } });
		if (s.status !== 200) continue;
		const viewer = (s.data as { viewer?: { is_participant?: boolean } }).viewer;
		if (viewer?.is_participant === true) out.push(it);
	}
	return out;
}

async function keepsakes(request: Req): Promise<MyKeepsake[]> {
	const res = await request('GET', '/me/azit');
	expect(res.status).toBe(200);
	return (res.data as { keepsakes: MyKeepsake[] }).keepsakes;
}

describe('mock: a revealed joined season gives a received keepsake (#730)', () => {
	it('the_default_mock_account_has_a_revealed_joined_season_to_test_with', async () => {
		// 아래 시험이 빈 말이 되지 않게: 기본 모의 계정(끝자리 0000, 털실)에게 공개가 지난 참여 시즌(J01N-BBBB 류)이 있다
		const request = client();
		await login(request, '01012340000');
		const joined = await revealedJoined(request);
		expect(
			joined.map((x) => x.invite_code),
			'공개가 지난 참여 시즌이 하나 이상(모의 머리말: J01N-BBBB 공개 후 3일)'
		).not.toEqual([]);
	});

	it('after_a_revealed_joined_season_my_azit_keepsakes_are_not_empty_so_no_start_cards', async () => {
		const request = client();
		await login(request, '01012340000');
		const joined = await revealedJoined(request);
		expect(joined.length).toBeGreaterThan(0);
		const list = await keepsakes(request);
		expect(list, '목록 없음이 아니다(시작 카드가 나오지 않는다)').not.toEqual([]);
	});

	it('each_revealed_joined_season_year_is_a_received_tree_in_my_azit', async () => {
		const request = client();
		await login(request, '01012340000');
		const joined = await revealedJoined(request);
		expect(joined.length).toBeGreaterThan(0);
		const list = await keepsakes(request);
		for (const s of joined) {
			const year = seoulYear(s.reveal_at);
			const hit = list.find(
				(k) => k.state === 'received' && k.year === year && k.object_type === (s.object_type ?? 'tree')
			);
			expect(hit, `${s.invite_code}(공개 ${s.reveal_at})로 받은 기념품 ${year} 트리가 목록에 있다`).toBeDefined();
			expect(hit?.reveal_at ?? null, '받은 기념품의 reveal_at은 null(계약)').toBeNull();
		}
	});

	it('the_received_keepsake_stays_after_reading_the_season_summary_and_answers_again', async () => {
		// 도착 장면을 본 뒤(마당 요약·답 목록을 읽은 뒤) 아지트에 가도 같다: 읽기가 기념품을 바꾸지 않는다
		const request = client();
		await login(request, '01012340000');
		const joined = await revealedJoined(request);
		expect(joined.length).toBeGreaterThan(0);
		for (const s of joined) {
			await request('GET', '/invites/{code}/answers', { params: { code: s.invite_code } });
			await request('POST', '/invites/{code}/reveal-seen', { params: { code: s.invite_code } });
		}
		const list = await keepsakes(request);
		for (const s of joined)
			expect(list.some((k) => k.state === 'received' && k.year === seoulYear(s.reveal_at))).toBe(true);
	});
});
