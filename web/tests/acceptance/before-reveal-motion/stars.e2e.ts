// 공개 전 마당의 별(#765): 별 개수와 반짝임이 공개 후 마당과 같다.
// 명세: docs/design/flows/07-after-reveal.md "공개 전 마당" 표 "별 개수, 별 반짝" 줄, "마당 값" 표(하늘 띠 별 0.02, 반짝이는 장면 별 24개).
// 별은 장면 캔버스에 그려져 문서에 이름이 없다. 그래서 하늘 위쪽에서 시간에 따라 색이 바뀌는 점의 수를 두 마당에서 세어 견준다.
import { expect, test, type Page } from '@playwright/test';
import { LIVING, only } from '../feedback-714-scene/helpers';
import { BIG, openYardFrozen } from '../feedback-714-scene/yard';
import { MINE, OTHERS, SNOW, fixRandom, openFrozen } from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR', actionTimeout: 10_000 });
test.describe.configure({ timeout: 120_000 });

/** 하늘 위쪽(트리와 사람이 없는 곳)에서 색이 바뀐 점의 수. 붙어 있는 화소는 한 점이다 */
async function twinklingSpots(page: Page): Promise<number> {
	const view = page.viewportSize() ?? { width: 390, height: 844 };
	const clip = { x: 0, y: 0, width: view.width, height: Math.round(view.height * 0.15) };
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
		let spots = 0;
		for (let i = 0; i < w * h; i += 1) {
			if (!moved[i]) continue;
			spots += 1;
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

test('as_many_stars_twinkle_before_reveal_as_after_reveal', async ({ page, context }) => {
	await fixRandom(page, 1);
	await openFrozen(page, { mine: MINE, others: OTHERS });
	const before = await twinklingSpots(page);
	const later = await context.newPage();
	await fixRandom(later, 1);
	await openYardFrozen(later, BIG);
	const after = await twinklingSpots(later);
	expect(after, '공개 후 마당에서 반짝이는 별이 보인다(재는 방법 확인)').toBeGreaterThan(5);
	// 겹친 점이 한 점으로 세어질 수 있어 조금의 차이는 둔다. 앞 값(띠 별 0.008, 장면 별 정지)이면 절반보다 적다
	expect(Math.abs(before - after), `공개 전 ${before}개, 공개 후 ${after}개`).toBeLessThanOrEqual(3);
});
