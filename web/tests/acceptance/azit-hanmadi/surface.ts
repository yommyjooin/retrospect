// 남의 아지트 시즌 안 화면에서 가람의 질문 0 답의 한 장 화면을 ../hanmadi/surface.ts의 Surface로 다룬다.
// flows 7 "한마디 요청 결과": "그 답"은 한 장 화면에서 지금 보이는 장이다(#568 12-19 대표 U1: 시즌 안 목록에는 입력 줄이 없다).
// #568 acceptance-change: 앞 판은 목록의 그 답 묶음(article) 안이었다. 공개 이름은 ../season-view/README.md.
import { expect } from '@playwright/test';
import type { Surface } from '../hanmadi/surface';
import { cardButton, onePage } from '../season-view/helpers';
import { installAzitHanmadi } from './fake';
import { BODY, O, O_SEASON, q } from './helpers';
import { placeholderFor, RETRY } from '../hanmadi/helpers';

export const azitSurface: Surface = {
	id: 'azit',
	install: async (page, seeds) => {
		const { api, comments } = await installAzitHanmadi(page, seeds);
		return { api, comments };
	},
	open: async (page) => {
		await page.goto(O_SEASON);
		const button = cardButton(page, q(0).text);
		await expect(button).toBeVisible();
		// 그 사이 웹 첫 주소로 갔으면(401) 열지 않는다
		if (new URL(page.url()).pathname === '/') return;
		await button.click().catch(() => undefined);
		await expect
			.poll(async () => new URL(page.url()).pathname === '/' || (await onePage(page).isVisible()))
			.toBe(true);
		if (new URL(page.url()).pathname !== '/') await expect(onePage(page)).toContainText(BODY.garamQ0);
	},
	scope: (page) => onePage(page),
	input: (page) => onePage(page).getByPlaceholder(placeholderFor(O), { exact: true }),
	send: (page) => onePage(page).getByRole('button', { name: '쓰기', exact: true }),
	items: (page) => onePage(page).getByRole('list', { name: '한마디', exact: true }).getByRole('listitem'),
	retry: (page) => onePage(page).getByRole('button', { name: RETRY, exact: true }),
	body: BODY.garamQ0
};
