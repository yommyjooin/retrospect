// 남의 아지트 시즌 안 화면의 한마디 요청 결과(flows 11 "남의 아지트" 경계 표 "한마디 요청 결과(모든 응답)": 7절 표 그대로).
// 넘겨보기 카드와 같은 테스트(../hanmadi/request-results.ts)를 이 화면에 돌린다. 여기에만 있는 것: 두 답이 함께 GET 401.
import { expect, test } from '@playwright/test';
import { GET_COMMENTS } from '../hanmadi/fake-comments';
import {
	UNAUTHORIZED,
	defineRequestResultTests,
	endSession,
	expectFirstAddressOnce,
	watchArrivals
} from '../hanmadi/request-results';
import { othersOnGaram } from '../hanmadi/scenarios';
import { installAzitHanmadi } from './fake';
import { O_SEASON, onGaramQ1 } from './helpers';
import { azitSurface } from './surface';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

defineRequestResultTests(azitSurface);

test.describe('azit season page only', () => {
	test('two_answers_refused_with_401_at_the_same_time_go_to_the_first_address_once', async ({ page }) => {
		const { api, comments } = await installAzitHanmadi(page, [...othersOnGaram(), ...onGaramQ1()]);
		const arrivals = await watchArrivals(page);
		comments.on(GET_COMMENTS, () => {
			endSession(api);
			return { ...UNAUTHORIZED, delayMs: 800 };
		});
		await page.goto(O_SEASON);
		await expect.poll(() => comments.callsTo(GET_COMMENTS).length, { timeout: 10_000 }).toBeGreaterThanOrEqual(2);
		await expectFirstAddressOnce(page, arrivals);
	});
});
