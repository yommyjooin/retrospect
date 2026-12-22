// 공개 전 마당: 사람은 앞줄 가운데부터 선다(이슈 #678, PM 기본값). 대표 12-22 실기기: "마당에 사람은 왼쪽부터 세우지 말고,
// 가운데부터 채우기"(1명일 때 '나'가 앞줄 맨 왼쪽이었다).
// 실제 마당(/i/{code}, 가짜 API)에서 사람 버튼이 선 곳을 잰다. 자리 → 칸은 그대로(web-client-scene.md 4-3)이고 버튼은 사람 수와
// 상관없이 움직이지 않는다(4-4). 그래서 같은 화면에서 10명일 때의 버튼 10개로 자리 0–9의 곳을 먼저 잰다:
// 앞줄(아래 줄)은 왼쪽부터 자리 0 … nF−1, 뒷줄은 왼쪽부터 B0(8)·B1(6)·B2(7)·B3(9) 중 그 폭에서 쓰는 칸.
// 그다음 n명일 때 선 버튼이 이슈의 차례(order-rule.ts)의 앞 n자리와 같은지 본다.
// 공개 후 31명 이상 마당(standing)은 이 규칙 밖이다(reveal-spec.md 6-2: 여덟 자리가 늘 다 차고 나는 자리 8). README 참고.
import { expect, test, type Locator, type Page } from '@playwright/test';
import { installApi, type FakeApi } from '../flow-02/fake-api';
import { meButton, openYard, waitingPeople } from '../flow-02/helpers';
import { backSeatsLeftToRight, fillOrder, frontCount } from './order-rule';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

type Center = { x: number; y: number };
/** 같은 화면에서 잰 버튼 가운데끼리 같은 곳으로 보는 거리(px) */
const SAME = 1.5;

const NINE_OTHERS = ['가람', '눈오리', '단팥', '도토리', '모과', '몽글', '솔방울', '귤껍질', '하늘'];

function widthOf(page: Page): number {
	const v = page.viewportSize();
	if (!v) throw new Error('화면 크기를 모름');
	return v.width;
}

async function centers(buttons: Locator, count: number): Promise<Center[]> {
	await expect(buttons).toHaveCount(count);
	const out: Center[] = [];
	for (const b of await buttons.all()) {
		const r = await b.boundingBox();
		if (!r) throw new Error('사람 버튼 상자를 못 잼');
		out.push({ x: r.x + r.width / 2, y: r.y + r.height / 2 });
	}
	return out;
}

/** 10명일 때 버튼 10개 → 자리 번호별 가운데. 아래 줄이 앞줄(왼쪽부터 0 … nF−1), 위 줄이 뒷줄 */
function seatMap(width: number, ten: Center[]): Map<number, Center> {
	expect(ten).toHaveLength(10);
	const maxY = Math.max(...ten.map((c) => c.y));
	const front = ten.filter((c) => maxY - c.y < SAME).sort((a, b) => a.x - b.x);
	const back = ten.filter((c) => maxY - c.y >= SAME).sort((a, b) => a.x - b.x);
	const nF = frontCount(width);
	expect(front, `${width}px 앞줄 ${nF}칸`).toHaveLength(nF);
	const backSeats = backSeatsLeftToRight(width);
	expect(back, `${width}px 뒷줄 ${backSeats.length}칸`).toHaveLength(backSeats.length);
	const map = new Map<number, Center>();
	front.forEach((c, j) => map.set(j, c));
	back.forEach((c, i) => map.set(backSeats[i] ?? -1, c));
	return map;
}

/** 잰 버튼 가운데마다 같은 곳의 자리 번호(작은 것부터) */
function seatsAt(map: Map<number, Center>, got: Center[]): number[] {
	return got
		.map((c) => {
			const hit = [...map].find(([, s]) => Math.abs(s.x - c.x) < SAME && Math.abs(s.y - c.y) < SAME);
			expect(hit, `(${c.x.toFixed(1)}, ${c.y.toFixed(1)})에 선 사람이 자리 0–9 어느 곳에도 없다`).toBeDefined();
			return hit?.[0] ?? -1;
		})
		.sort((a, b) => a - b);
}

const firstN = (width: number, n: number) =>
	fillOrder(width)
		.slice(0, n)
		.sort((a, b) => a - b);

/** 로그인 전 마당: 뒷모습 n명(people_count, 최대 10) */
async function backFigures(page: Page, api: FakeApi, n: number): Promise<Center[]> {
	api.peopleCountOverride = n;
	await page.reload();
	await expect(page.getByRole('button', { name: '트리: 질문 보기' })).toBeVisible();
	return centers(waitingPeople(page), n);
}

async function openLoggedOutYard(page: Page): Promise<FakeApi> {
	const api = await installApi(page, {
		loggedIn: false,
		nickname: null,
		peopleCount: 10
	});
	await openYard(page);
	return api;
}

function loggedOutCases(): void {
	for (let n = 1; n <= 10; n++) {
		test(`before_login_${n}_back_figures_stand_on_the_first_${n}_seats_of_the_center_out_order`, async ({ page }) => {
			const width = widthOf(page);
			const api = await openLoggedOutYard(page);
			const map = seatMap(width, await centers(waitingPeople(page), 10));
			const got = await backFigures(page, api, n);
			expect(seatsAt(map, got), `${width}px ${n}명`).toEqual(firstN(width, n));
		});
	}

	test('before_login_one_back_figure_is_not_at_the_left_end_of_the_front_row', async ({ page }) => {
		const width = widthOf(page);
		const api = await openLoggedOutYard(page);
		const map = seatMap(width, await centers(waitingPeople(page), 10));
		const [one] = await backFigures(page, api, 1);
		const left = map.get(0);
		const right = map.get(frontCount(width) - 1);
		if (!one || !left || !right) throw new Error('잴 수 없음');
		expect(one.x - left.x, '맨 왼쪽 자리가 아니다').toBeGreaterThan(SAME);
		// 앞줄 가운데: 줄 양끝 가운데에서 반 칸(이웃 버튼 간격의 반) 안, 왼쪽이거나 정가운데
		const mid = (left.x + right.x) / 2;
		const gap = (right.x - left.x) / (frontCount(width) - 1);
		expect(one.x, '앞줄 가운데 또는 가운데 왼쪽').toBeLessThanOrEqual(mid + SAME);
		expect(mid - one.x, '가운데에서 반 칸 안').toBeLessThanOrEqual(gap / 2 + SAME);
	});

	test('before_login_one_more_person_does_not_move_anyone_already_standing', async ({ page }) => {
		const width = widthOf(page);
		const api = await openLoggedOutYard(page);
		let prev = await backFigures(page, api, 1);
		for (let n = 2; n <= 10; n++) {
			const now = await backFigures(page, api, n);
			for (const c of prev) {
				expect(
					now.some((d) => Math.abs(d.x - c.x) < SAME && Math.abs(d.y - c.y) < SAME),
					`${width}px ${n - 1}명 → ${n}명: (${c.x.toFixed(1)}, ${c.y.toFixed(1)})의 사람이 그대로 있다`
				).toBe(true);
			}
			prev = now;
		}
	});
}

function participantCases(): void {
	/** 나(털실, 보이는 답 하나) + 다른 함께한 사람. 10명으로 자리 곳을 잰 뒤 다른 사람 수를 바꾼다 */
	async function openWithTen(page: Page): Promise<{ api: FakeApi; map: Map<number, Center> }> {
		const api = await installApi(page, {
			mine: [{ question: 0, body: '뜨개질' }],
			others: [...NINE_OTHERS]
		});
		await openYard(page);
		const all = page.getByRole('button', {
			name: /^(털실\s?\(나\)|가람|눈오리|단팥|도토리|모과|몽글|솔방울|귤껍질|하늘)$/
		});
		const map = seatMap(widthOf(page), await centers(all, 10));
		return { api, map };
	}

	async function withOthers(page: Page, api: FakeApi, others: string[]): Promise<Center[]> {
		api.others.splice(0, api.others.length, ...others);
		await page.reload();
		await expect(meButton(page, '털실')).toHaveCount(1);
		const names = ['털실\\s?\\(나\\)', ...others].join('|');
		return centers(page.getByRole('button', { name: new RegExp(`^(${names})$`) }), others.length + 1);
	}

	test('me_alone_in_the_season_stands_in_the_front_row_center_not_at_its_left_end', async ({ page }) => {
		const width = widthOf(page);
		const { api, map } = await openWithTen(page);
		const got = await withOthers(page, api, []);
		expect(seatsAt(map, got), `${width}px 나 혼자`).toEqual([fillOrder(width)[0]]);
		expect(seatsAt(map, got)).not.toEqual([0]);
	});

	for (const n of [2, 3, 5, 8]) {
		test(`with_me_and_${n - 1}_others_the_${n}_named_people_stand_on_the_first_${n}_center_out_seats`, async ({
			page
		}) => {
			const width = widthOf(page);
			const { api, map } = await openWithTen(page);
			const got = await withOthers(page, api, NINE_OTHERS.slice(0, n - 1));
			expect(seatsAt(map, got), `${width}px ${n}명`).toEqual(firstN(width, n));
		});
	}
}

test.describe('yard seats fill from the center, project width (390: 8+2, 360: 7+3)', () => {
	loggedOutCases();
	participantCases();
});

test.describe('yard seats fill from the center at 320px (6+4)', () => {
	test.use({ viewport: { width: 320, height: 568 }, deviceScaleFactor: 2 });
	loggedOutCases();
	participantCases();
});
