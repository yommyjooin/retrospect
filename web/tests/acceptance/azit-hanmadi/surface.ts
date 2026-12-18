// 남의 아지트 시즌 안 화면의 그 답 묶음(가람의 질문 0 답 article)을 ../hanmadi/surface.ts의 Surface로 다룬다.
// flows 11 "남의 아지트" 경계 표 "한마디 요청 결과(모든 응답)": 넘겨보기 카드와 같다(7절 표 그대로).
import { expect } from '@playwright/test';
import type { Surface } from '../hanmadi/surface';
import { installAzitHanmadi } from './fake';
import { BODY, O_SEASON, answerArticle, inputIn, itemsIn, q, retryIn, sendIn } from './helpers';

export const azitSurface: Surface = {
	id: 'azit',
	install: async (page, seeds) => {
		const { api, comments } = await installAzitHanmadi(page, seeds);
		return { api, comments };
	},
	open: async (page) => {
		await page.goto(O_SEASON);
		await expect(answerArticle(page, q(0))).toContainText(BODY.garamQ0);
	},
	scope: (page) => answerArticle(page, q(0)),
	input: (page) => inputIn(answerArticle(page, q(0))),
	send: (page) => sendIn(answerArticle(page, q(0))),
	items: (page) => itemsIn(answerArticle(page, q(0))),
	retry: (page) => retryIn(answerArticle(page, q(0))),
	body: BODY.garamQ0
};
