// 두 요소의 자리를 한 순간에 함께 잰다. boundingBox()를 두 번 부르면 사이에 화면이 움직인다.
// WebKit은 바쁠 때 시트가 다 올라오기 직전 한 프레임의 자리를 수백 px 아래로 돌려주기도 한다(#793 CI):
// 그 프레임에서 앞 요소를, 다음 프레임에서 뒤 요소를 재면 위아래가 뒤집혀 보인다. 한 프레임 안의 순서는 늘 맞다.
import { expect, type Locator } from '@playwright/test';

/** upper가 lower보다 위에 있다(위끝 비교). 둘 다 하나씩 있고 크기가 있어야 한다. */
export async function expectAbove(upper: Locator, lower: Locator, message: string): Promise<void> {
	const lowerHandle = await lower.elementHandle();
	const at = await upper.evaluate((a, b) => {
		const box = (el: Element | null) => {
			const r = el?.getBoundingClientRect();
			return r && r.width > 0 && r.height > 0 ? r.y : null;
		};
		return { upper: box(a), lower: box(b) };
	}, lowerHandle);
	const { upper: up, lower: low } = at;
	expect(up !== null && low !== null && up < low, `${message}: ${JSON.stringify(at)}`).toBe(true);
}
