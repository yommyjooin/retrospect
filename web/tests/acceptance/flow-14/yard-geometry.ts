// 시즌 탭 빈 상태 마당(눈 마당 + 트리)의 자리를 화면 픽셀로 잰다(이슈 #421, #320 후속).
// 기준: 시안 design/current/flow-14-season-tab.md "구현 기준: 빈 상태 말풍선" + 정함 5.
//
// 트리·별 빛·선물은 마당 canvas 한 장에 그려진다. DOM 상자가 없으므로 canvas 픽셀에서 찾는다.
// 말풍선은 canvas 밖의 글 요소라 canvas 픽셀에 들어가지 않는다(말풍선이 트리를 덮어도 트리를 잴 수 있다).
// 구현 코드의 좌표 이름(CENTER_Y, cssY 등)은 쓰지 않는다. 화면에 그려진 색만 본다.
//
// 색 기준(밤 테마, 첫 시즌, 2026-12-15 화면에서 확인):
// - 트리 잎: 초록이 빨강보다 25 넘게, 파랑보다 5 넘게 크다.
// - 별: 밝은 노랑(R>200, G>170, B<120).
// - 별 빛(둥근 빛 무리): 회갈색. R 40–120, |R−G| ≤ 12, B ≤ R+45. 하늘(R ≤ 30)·눈(밝음)·잎(초록)과 다르다.
// - 선물: 빨간 상자. 한 줄에 빨강(R>150, G<90, B<100) 픽셀이 30개 이상인 첫 줄이 위쪽 끝이다.
//   트리 장식·울타리 전구의 빨강은 한 줄에 30개가 되지 않는다.
import { expect, type Locator, type Page } from '@playwright/test';

/** 뷰포트 CSS px 좌표(세로) */
export interface YardLandmarks {
	/** 트리 가로 가운데(별의 가로 가운데) */
	treeX: number;
	/** 별 위쪽 끝 = 트리 그림의 위쪽 끝 */
	starTop: number;
	/** 트리 잎의 아래쪽 끝 = 트리 그림의 아래쪽 끝(몸통은 선물에 가린다) */
	treeBottom: number;
	/** 별 빛 무리의 아래쪽 끝 */
	glowBottom: number;
	/** 선물(빨간 상자) 위쪽 끝 */
	giftTop: number;
}

/** 빈 상태 마당의 canvas. 화면(main) 안에 하나 */
export const yardCanvas = (page: Page) => page.locator('main canvas');

/** canvas 픽셀에서 트리·별 빛·선물 자리를 잰다. 못 찾으면 그 이름을 적은 문장을 돌려준다. */
export async function measureYard(page: Page): Promise<YardLandmarks | string> {
	const canvas = yardCanvas(page);
	const count = await canvas.count();
	if (count !== 1) return `마당 canvas가 하나가 아니다: ${count}개`;
	return canvas.evaluate((el) => {
		const c = el as HTMLCanvasElement;
		const ctx = c.getContext('2d');
		if (!ctx) return 'canvas 2d 맥락을 얻지 못했다';
		const box = c.getBoundingClientRect();
		const W = c.width;
		const H = c.height;
		if (W === 0 || H === 0 || box.width === 0 || box.height === 0) return `canvas 크기가 0이다: ${W}x${H}`;
		const sx = W / box.width;
		const sy = H / box.height;
		const d = ctx.getImageData(0, 0, W, H).data;
		const cx = Math.round(W / 2);
		type Test = (r: number, g: number, b: number) => boolean;
		const countRow = (y: number, halfCss: number, f: Test) => {
			const half = Math.round(halfCss * sx);
			let n = 0;
			for (let x = Math.max(0, cx - half); x < Math.min(W, cx + half); x++) {
				const i = (y * W + x) * 4;
				if (f(d[i] ?? 0, d[i + 1] ?? 0, d[i + 2] ?? 0)) n++;
			}
			return n;
		};
		const green: Test = (r, g, b) => g > r + 25 && g > b + 5;
		const star: Test = (r, g, b) => r > 200 && g > 170 && b < 120;
		const glow: Test = (r, g, b) => r >= 40 && r <= 120 && Math.abs(r - g) <= 12 && b <= r + 45;
		const red: Test = (r, g, b) => r > 150 && g < 90 && b < 100;
		const k = sx; // 줄당 픽셀 수 기준은 CSS px 기준이라 배율을 곱한다
		let starTop = -1;
		let greenTop = -1;
		let treeBottom = -1;
		for (let y = 0; y < H; y++) {
			if (starTop < 0 && countRow(y, 50, star) >= 2 * k) starTop = y;
			if (greenTop < 0 && countRow(y, 50, green) >= 4 * k) greenTop = y;
			if (countRow(y, 140, green) >= 6 * k) treeBottom = y;
		}
		if (starTop < 0) return '별(밝은 노랑)을 찾지 못했다';
		if (greenTop < 0 || treeBottom <= greenTop) return '트리 잎(초록)을 찾지 못했다';
		// 별 빛은 별 아래부터 트리 위쪽 1/3 안에서 찾는다(그 아래 회색은 울타리·집이다)
		const third = greenTop + (treeBottom - greenTop) / 3;
		let glowBottom = -1;
		for (let y = starTop; y < third; y++) if (countRow(y, 50, glow) >= 3 * k) glowBottom = y;
		if (glowBottom < 0) return '별 빛 무리를 찾지 못했다';
		let giftTop = -1;
		for (let y = greenTop; y < H; y++) {
			if (countRow(y, 140, red) >= 30 * k) {
				giftTop = y;
				break;
			}
		}
		if (giftTop < 0) return '선물(빨간 상자)을 찾지 못했다';
		// 별의 가로 가운데: 별 줄들의 노랑 픽셀 x 평균
		let sum = 0;
		let n = 0;
		for (let y = starTop; y < Math.min(H, starTop + Math.round(12 * sy)); y++) {
			for (let x = Math.max(0, cx - Math.round(50 * sx)); x < Math.min(W, cx + Math.round(50 * sx)); x++) {
				const i = (y * W + x) * 4;
				if (star(d[i] ?? 0, d[i + 1] ?? 0, d[i + 2] ?? 0)) {
					sum += x;
					n++;
				}
			}
		}
		const toY = (y: number) => box.top + y / sy;
		return {
			treeX: box.left + sum / n / sx,
			starTop: toY(starTop),
			treeBottom: toY(treeBottom + 1),
			glowBottom: toY(glowBottom + 1),
			giftTop: toY(giftTop)
		};
	});
}

/** 마당이 그려질 때까지 기다렸다가 잰다 */
export async function yardLandmarks(page: Page): Promise<YardLandmarks> {
	let found: YardLandmarks | null = null;
	await expect
		.poll(
			async () => {
				const m = await measureYard(page);
				if (typeof m === 'string') return m;
				found = m;
				return null;
			},
			{
				timeout: 5_000,
				message: '빈 상태 마당의 트리·별 빛·선물을 canvas에서 찾아야 한다'
			}
		)
		.toBeNull();
	if (found === null) throw new Error('마당을 재지 못했다');
	return found;
}

export interface TailPixels {
	/** 말풍선 위쪽 가운데 바로 위 칸의 종이색 픽셀 수(CSS px² 단위) */
	paper: number;
	/** 같은 칸의 테두리색(어두운) 픽셀 수 */
	line: number;
	/** 같은 크기의 칸을 왼쪽·오른쪽으로 40px 옮긴 곳의 종이색 픽셀 수 중 큰 값 */
	paperBeside: number;
}

/**
 * 말풍선 꼬리를 화면 그림(스크린숏)에서 센다. 꼬리는 `::before`라 locator로 잡지 못한다.
 * 그래서 말풍선 위쪽 끝 바로 위 24x12 칸에 말풍선 바탕색(종이)과 테두리색이 정말 그려졌는지 본다.
 * 스크린숏이라 덮개·잘림·숨김이 있으면 그대로 0이 된다.
 */
export async function tailPixels(page: Page, bubble: Locator, dx = 0): Promise<TailPixels> {
	const box = await bubble.boundingBox();
	if (!box) throw new Error('말풍선 상자가 없다');
	const colors = await bubble.evaluate((el) => {
		const s = getComputedStyle(el);
		return { paper: s.backgroundColor, line: s.borderTopColor };
	});
	const cx = box.x + box.width / 2 + dx;
	const clip = {
		x: Math.round(cx - 60),
		y: Math.max(0, Math.round(box.y - 12)),
		width: 120,
		height: 12
	};
	const png = await page.screenshot({ clip, animations: 'disabled' });
	return page.evaluate(
		async ({ b64, paper, line, clipWidth }) => {
			const rgb = (css: string) => (css.match(/\d+(\.\d+)?/g) ?? []).slice(0, 3).map(Number);
			const P = rgb(paper);
			const L = rgb(line);
			const img = new Image();
			img.src = `data:image/png;base64,${b64}`;
			await img.decode();
			const c = document.createElement('canvas');
			c.width = img.width;
			c.height = img.height;
			const ctx = c.getContext('2d');
			if (!ctx) return { paper: 0, line: 0, paperBeside: 0 };
			ctx.drawImage(img, 0, 0);
			const d = ctx.getImageData(0, 0, c.width, c.height).data;
			const s = c.width / clipWidth;
			const near = (i: number, ref: number[], tol: number) =>
				Math.abs((d[i] ?? 0) - (ref[0] ?? 0)) <= tol &&
				Math.abs((d[i + 1] ?? 0) - (ref[1] ?? 0)) <= tol &&
				Math.abs((d[i + 2] ?? 0) - (ref[2] ?? 0)) <= tol;
			// 칸 가로 범위(CSS px, clip 기준): 가운데 [48,72), 왼쪽 [8,32), 오른쪽 [88,112)
			const countIn = (x0: number, ref: number[], tol: number) => {
				let n = 0;
				for (let y = 0; y < c.height; y++) {
					for (let x = Math.round(x0 * s); x < Math.round((x0 + 24) * s); x++) {
						if (near((y * c.width + x) * 4, ref, tol)) n++;
					}
				}
				return n / (s * s);
			};
			return {
				paper: countIn(48, P, 8),
				line: countIn(48, L, 40),
				paperBeside: Math.max(countIn(8, P, 8), countIn(88, P, 8))
			};
		},
		{
			b64: png.toString('base64'),
			paper: colors.paper,
			line: colors.line,
			clipWidth: clip.width
		}
	);
}
