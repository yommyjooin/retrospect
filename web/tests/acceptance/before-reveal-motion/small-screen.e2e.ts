// 작은 화면에 사람 열 명(#765 Q2-765a B): 맞는 자리가 있으면 땅 사건이 나오고, 금지 구역과 겹치지 않는다.
// 명세: docs/design/flows/07-after-reveal.md Q2-765a, 시험 문장 26. 자리가 있는지·없는지의 성질은 living-place.test.ts가 본다.
import { expect, test } from '@playwright/test';
import { LIVING } from '../feedback-714-scene/helpers';
import { MINE, NINE_OTHERS, TWO_SLOTS, fixRandom, openFrozen, watchZones } from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR', actionTimeout: 10_000 });
test.describe.configure({ timeout: 180_000 });

test.beforeEach(() => {
	test.skip(test.info().project.name === 'chromium-360', '화면 크기를 시험이 정한다. chromium-390에서 한 번 돈다');
});

for (const [width, height] of [
	[375, 667],
	[360, 640]
] as const) {
	test.describe(`${width}x${height}`, () => {
		test.use({ viewport: { width, height } });
		for (const seed of [1, 2, 3]) {
			test(`with_ten_people_at_${width}x${height}_events_never_cross_a_blocked_box_seed_${seed}`, async ({ page }) => {
				await fixRandom(page, seed);
				await openFrozen(page, { mine: MINE, others: NINE_OTHERS });
				await expect(page.locator(LIVING).first(), '사건 층이 있다').toBeAttached();
				const r = await watchZones(page, TWO_SLOTS);
				expect(r.hits).toEqual([]);
				if (width === 375) {
					// 375×667에는 토끼의 자리가 있다(약 45px, Q2-765a "사실"). 첫 칸은 1.5초에 시작하고 둘째 칸은 6.5초보다 이르지 않다
					expect(
						r.counts.filter((c) => c.t < 6_000 && c.drawn > 0).length,
						'첫 칸 토끼가 보인다'
					).toBeGreaterThan(0);
				}
			});
		}
	});
}
