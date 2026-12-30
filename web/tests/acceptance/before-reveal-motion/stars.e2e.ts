// 공개 전 마당의 별(#765): 별 개수와 반짝임이 공개 후 마당과 같다.
// 명세: docs/design/flows/07-after-reveal.md "공개 전 마당" 표 "별 개수, 별 반짝" 줄, "마당 값" 표(하늘 띠 별 0.02, 반짝이는 장면 별 24개).
// 12-30 #871: 공개 후 마당 아래에 공개일 질문의 봉투 줄이 있으면 장면이 그만큼 낮아져 하늘과 그 안의 별도 준다(두 마당이 같다).
// 그래서 장면의 높이를 같게 하고 견준다: 줄이 없는 마당(공개일 질문이 없는 시즌)은 같은 화면에서, 줄이 있는 마당은 줄의 칸만큼 높은 화면에서.
// 별은 장면 캔버스에 그려져 문서에 이름이 없다. 그래서 하늘 위쪽에서 시간에 따라 색이 바뀌는 점의 수를 두 마당에서 세어 견준다.
import { expect, test, type Page } from '@playwright/test';
import { LIVING, ME_RING, only, pauseBeforeOpen, runUntil, runUntilVisible } from '../feedback-714-scene/helpers';
import { NOW, installApi } from '../flow-03/fake-api';
import { YARD_PATH, anyTree } from '../flow-03/helpers';
import { line } from '../yard-letter/helpers';
import { MINE, OTHERS, SNOW, fixRandom, openFrozen } from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR', actionTimeout: 10_000 });
test.describe.configure({ timeout: 120_000 });

const WIDTH = 390;
const HEIGHT = 844;
/** 세는 하늘의 높이: 트리 바로 위까지(띠 별과 장면 안 하늘 별이 함께 든다). 화면이 높아져도 같다 */
const SKY = 165;

/** 공개 후 마당을 이 높이의 화면에서 멈춘 시계로 연다. letter가 거짓이면 공개일 질문이 없는 시즌이라 봉투 줄이 없다 */
async function openAfter(page: Page, height: number, letter: boolean): Promise<void> {
	await page.setViewportSize({ width: WIDTH, height });
	await fixRandom(page, 1);
	const api = await installApi(page);
	if (!letter) {
		const all = api.questions as { answer_phase: string }[];
		all.splice(0, all.length, ...all.filter((q) => q.answer_phase === 'before_reveal'));
	}
	await pauseBeforeOpen(page, Date.parse(NOW) + 60_000);
	await page.goto(YARD_PATH);
	await runUntilVisible(page, anyTree(page));
	await runUntil(page, async () => (await page.locator(ME_RING).count()) > 0, 3_000);
	await expect(line(page)).toHaveCount(letter ? 1 : 0);
}

/** 하늘 위쪽(트리와 사람이 없는 곳)에서 색이 바뀐 점의 자리("x,y"). 붙어 있는 화소는 한 점이다 */
async function twinklingSpots(page: Page): Promise<string[]> {
	const clip = { x: 0, y: 0, width: WIDTH, height: SKY };
	const style = only('canvas', `${LIVING}, ${LIVING} *, ${SNOW}, ${SNOW} *`);
	const shots: string[] = [];
	for (let i = 0; i < 24; i += 1) {
		shots.push((await page.screenshot({ clip, style, scale: 'css' })).toString('base64'));
		await page.clock.runFor(350);
	}
	return page.evaluate(async (list) => {
		const load = async (b64: string) => {
			const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
			const bmp = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
			const c = new OffscreenCanvas(bmp.width, bmp.height);
			const ctx = c.getContext('2d');
			if (!ctx) throw new Error('2d 없음');
			ctx.drawImage(bmp, 0, 0);
			return ctx.getImageData(0, 0, bmp.width, bmp.height);
		};
		const first = await load(list[0] ?? '');
		const { width: w, height: h } = first;
		const moved = new Uint8Array(w * h);
		for (const b64 of list.slice(1)) {
			const now = await load(b64);
			for (let i = 0; i < w * h; i += 1)
				for (let k = 0; k < 3; k += 1)
					if (Math.abs((now.data[i * 4 + k] ?? 0) - (first.data[i * 4 + k] ?? 0)) > 8) moved[i] = 1;
		}
		const spots: string[] = [];
		for (let i = 0; i < w * h; i += 1) {
			if (!moved[i]) continue;
			spots.push(`${i % w},${Math.floor(i / w)}`);
			const stack = [i];
			moved[i] = 0;
			while (stack.length > 0) {
				const p = stack.pop() ?? 0;
				const x = p % w;
				for (const [q, ok] of [
					[p - 1, x > 0],
					[p + 1, x < w - 1],
					[p - w, p >= w],
					[p + w, p < w * (h - 1)]
				] as const)
					if (ok && moved[q]) {
						moved[q] = 0;
						stack.push(q);
					}
			}
		}
		return spots;
	}, shots);
}

for (const letter of [false, true]) {
	const id = letter ? 'with_the_letter_line' : 'without_the_letter_line';
	test(`as_many_stars_twinkle_before_reveal_as_after_reveal__${id}`, async ({ page, context }) => {
		await page.setViewportSize({ width: WIDTH, height: HEIGHT });
		await fixRandom(page, 1);
		await openFrozen(page, { mine: MINE, others: OTHERS });
		const spotsBefore = await twinklingSpots(page);
		const before = spotsBefore.length;
		let height = HEIGHT;
		if (letter) {
			const probe = await context.newPage();
			await openAfter(probe, HEIGHT, true);
			const box = await line(probe).boundingBox();
			if (!box) throw new Error('봉투 줄의 상자가 없다');
			height += Math.round(HEIGHT - box.y);
			await probe.close();
		}
		const later = await context.newPage();
		await openAfter(later, height, letter);
		const [a, b] = [await anyTree(page).boundingBox(), await anyTree(later).boundingBox()];
		expect(Math.abs((a?.y ?? 0) - (b?.y ?? 999)), '두 장면의 높이가 같다(재는 방법 확인)').toBeLessThanOrEqual(4);
		expect(a?.y, '세는 하늘에 트리가 없다(재는 방법 확인)').toBeGreaterThan(SKY);
		const spotsAfter = await twinklingSpots(later);
		const after = spotsAfter.length;
		expect(after, '공개 후 마당에서 반짝이는 별이 보인다(재는 방법 확인)').toBeGreaterThan(5);
		// 겹친 점이 한 점으로 세어질 수 있어 조금의 차이는 둔다. 앞 값(띠 별 0.008, 장면 별 정지)이면 절반보다 적다
		expect(Math.abs(before - after), `공개 전 ${before}개, 공개 후 ${after}개`).toBeLessThanOrEqual(3);
		// 화면도 장면도 같으면 같은 별이 반짝인다. 장면 안 별만 멈춘 것은 이 하늘에서 두 점 차이라 위의 수로는 놓친다
		if (!letter) expect(spotsBefore, '반짝이는 별의 자리').toEqual(spotsAfter);
	});
}
