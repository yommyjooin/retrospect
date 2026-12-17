// 남의 아지트 시즌 안 화면의 한마디(#511) 손잡이. 새 셀렉터·문구를 만들지 않는다:
// 한마디 셀렉터·문구는 ../hanmadi/helpers.ts(README "구현이 맞춰야 할 공개 이름")의 것을, 답(article)·주소는 ../azit-visit/helpers.ts의 것을 쓴다.
// 다른 점은 찾는 범위 하나다. 넘겨보기는 넘겨보기 화면 안에서 찾고, 여기서는 그 답의 article 안에서 찾는다(README "공개 이름").
import { expect, type Locator, type Page } from '@playwright/test';
import { answerOf, seasonPath } from '../azit-visit/helpers';
import { BODY, ME, q, seoulDay, type Question } from '../flow-03/fake-api';
import { toast } from '../flow-03/helpers';
import type { CommentSeed } from '../hanmadi/fake-comments';
import { RETRY, WROTE_TOAST, placeholderFor } from '../hanmadi/helpers';
import { CODE, installAzitHanmadi, type AzitHanmadi, type AzitHanmadiOptions } from './fake';

export { BODY, ME, q, seoulDay, toast };

/** 아지트 주인 O(흐름 03 기본 시즌의 가람: 질문 0·1에 답이 있다) */
export const O = '가람';
/** O의 시즌 안 화면 주소 `/azit/가람/7K3M-Q9TD` */
export const O_SEASON = seasonPath(O, CODE);

/** O의 이 질문 답(article). azit-visit "O의 답" 공개 이름 그대로 */
export const answerArticle = (p: Page, x: Question): Locator => answerOf(p, x.text);

// ----- 그 답(article) 안의 한마디: hanmadi 공개 이름과 같은 역할·이름 -----

/** 그 답의 한마디 목록: role=list, 이름이 정확히 "한마디" */
export const listIn = (article: Locator) => article.getByRole('list', { name: '한마디', exact: true });
export const itemsIn = (article: Locator) => listIn(article).getByRole('listitem');
export const itemIn = (article: Locator, body: string) => itemsIn(article).filter({ hasText: body });
/** 그 답의 입력 줄: 자리표시가 정확히 "{O}님에게 한마디" */
export const inputIn = (article: Locator, nickname = O) =>
	article.getByPlaceholder(placeholderFor(nickname), { exact: true });
/** 그 답의 "쓰기" */
export const sendIn = (article: Locator) => article.getByRole('button', { name: '쓰기', exact: true });
/** 그 답의 한마디 불러오기 실패 "다시 시도하기" */
export const retryIn = (article: Locator) => article.getByRole('button', { name: RETRY, exact: true });

/** 그 답 목록의 줄 글(위에서 아래로) */
export async function itemTextsIn(article: Locator): Promise<string[]> {
	return (await itemsIn(article).allInnerTexts()).map((t) => t.replace(/\s+/g, ' ').trim());
}

/** 줄 글들을 아는 본문으로 바꾼다(줄마다 처음 맞는 본문). 넘겨보기·아지트의 줄 모양이 달라도 순서를 견줄 수 있게 */
export function bodiesOf(texts: readonly string[], known: readonly string[]): string[] {
	return texts.map((t) => known.find((b) => t.includes(b)) ?? `?${t.slice(0, 20)}`);
}

// ----- 알림 -----

/** 그 답 안의 오류 줄(role=alert·status, 쓰기 토스트 빼고) */
export const errorLinesIn = (article: Locator) =>
	article
		.locator('[role="alert"], [role="status"]')
		.filter({ hasText: /\S/ })
		.filter({ hasNotText: WROTE_TOAST });

/**
 * 그 답 안에서 입력칸 바로 곁(위 또는 아래 120px 안)에 오류 줄이 보일 때까지 기다린다.
 * flows 7(Q7-19)은 "입력 줄 위", flows 11 경계 표는 "그 줄 아래 한 줄"이라 위·아래를 모두 받는다(README 모호한 점 3).
 */
export async function expectErrorLineNextTo(article: Locator, input: Locator): Promise<void> {
	const lines = errorLinesIn(article);
	await expect(lines.first()).toBeVisible({ timeout: 5_000 });
	await expect
		.poll(
			async () => {
				const ib = await input.boundingBox();
				if (!ib) return false;
				const n = await lines.count();
				for (let i = 0; i < n; i += 1) {
					const b = await lines.nth(i).boundingBox();
					if (!b || b.height <= 0) continue;
					const above = b.y + b.height <= ib.y + 1 && b.y + b.height >= ib.y - 120;
					const below = b.y >= ib.y + ib.height - 1 && b.y <= ib.y + ib.height + 120;
					if (above || below) return true;
				}
				return false;
			},
			{ timeout: 5_000, message: '입력 줄 바로 곁에 오류 줄이 없다' }
		)
		.toBe(true);
}

// ----- 준비 -----

/** 가짜를 깔고 O의 시즌 안 화면을 연다. 질문 0 답의 본문이 보일 때까지 기다린다 */
export async function openAzitSeason(
	page: Page,
	seeds: readonly CommentSeed[] = [],
	o: AzitHanmadiOptions = {}
): Promise<AzitHanmadi> {
	const fake = await installAzitHanmadi(page, seeds, o);
	await page.goto(O_SEASON);
	await expect(answerArticle(page, q(0))).toContainText(BODY.garamQ0);
	return fake;
}

/** O의 답 둘: 질문 0, 질문 1 */
export const O_Q0 = { by: O, q: 0 } as const;
export const O_Q1 = { by: O, q: 1 } as const;

/** O의 질문 1 답에 하늘이 쓴 한마디 둘(쓴 순서: 오래된 것 먼저). 화면(최신순): 나중 것 → 먼저 것 */
export const Q1_OLD = '하늘이 화분 이야기에 남긴 첫 한마디';
export const Q1_NEW = '눈오리가 화분 이야기에 남긴 한마디';
export function onGaramQ1(): CommentSeed[] {
	return [
		{ on: O_Q1, by: '하늘', body: Q1_OLD, at: '2026-12-25T12:00:00Z' },
		{ on: O_Q1, by: '눈오리', body: Q1_NEW, at: '2026-12-25T13:00:00Z' }
	];
}

/** 하늘이 쓰고 가람이 숨긴 한마디(나에게 오지 않는다) */
export const HIDDEN_BY_OWNER = '가람이 숨긴 하늘의 한마디';
export function hiddenOthersOnGaramQ0(): CommentSeed[] {
	return [{ on: O_Q0, by: '하늘', body: HIDDEN_BY_OWNER, at: '2026-12-25T16:00:00Z', hidden: true }];
}

/** 화면 글에서 날짜 글("12월 26일")을 찾는다(개수 검사에서 뺀다) */
export const datesIn = (text: string): string[] => text.match(/\d{1,2}월\s*\d{1,2}일/gu) ?? [];
