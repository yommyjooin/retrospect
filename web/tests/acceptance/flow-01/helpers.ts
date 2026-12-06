// 흐름 01 화면을 따라가는 손잡이. 셀렉터는 역할·이름·명세의 입력 속성만 쓴다(README "구현이 맞춰야 할 공개 이름").
import { expect, type Locator, type Page } from '@playwright/test';
import { CODE, QUESTIONS, routeKey, type FakeApi, type Icon, type Question } from './fake-api';

export const YARD_PATH = `/i/${CODE}`;
export const PHONE_INPUT = '010-1234-5678';
export const PHONE_DIGITS = '01012345678';

// --- 마당·시트·글쓰기 ---
export const tree = (p: Page) => p.getByRole('button', { name: '트리: 질문 보기' });
export const questionSheet = (p: Page) => p.getByRole('dialog', { name: '질문에 답하기' });
export const writeRow = (p: Page, q: Question) =>
	questionSheet(p).getByRole('button', {
		name: `${q.text}, 쓰기`,
		exact: true
	});
export const myAnswerRow = (p: Page, q: Question) =>
	questionSheet(p).getByRole('button', {
		name: `${q.text}, 내 답 고치기`,
		exact: true
	});
export const paper = (p: Page) => p.locator('textarea');
/** 글쓰기 머리의 "남기기"(12-06 3차 동사 "남기기", flow-01-entry.md "문구") */
export const hangButton = (p: Page) => p.getByRole('button', { name: '남기기', exact: true });
export const closeWriter = (p: Page) => p.getByRole('button', { name: '쓰지 않고 닫기', exact: true });
/** 글이 있는 role=status(토스트·말풍선). 빈 알림 자리는 세지 않는다. */
export const statusWith = (p: Page, text: string | RegExp) => p.getByRole('status').filter({ hasText: text });
export const anyStatusText = (p: Page) => p.getByRole('status').filter({ hasText: /\S/ });
export const meButton = (p: Page, nickname: string) =>
	p.getByRole('button', { name: new RegExp(`^${nickname}\\s?\\(나\\)$`) });

// --- 로그인 ---
export const phoneLogin = (p: Page) => p.getByRole('button', { name: '휴대폰 번호로 로그인', exact: true });
export const sheetClose = (p: Page) => p.getByRole('button', { name: '닫기', exact: true });
export const phoneField = (p: Page) => p.getByLabel('휴대폰 번호', { exact: true });
export const requestCode = (p: Page) => p.getByRole('button', { name: /^인증번호 받기/ });
export const otpField = (p: Page) => p.locator('input[autocomplete="one-time-code"]');
export const resend = (p: Page) =>
	p.getByRole('button', { name: /다시 받기/ }).or(p.getByRole('link', { name: /다시 받기/ }));
export const fixNumber = (p: Page) =>
	p
		.getByRole('button', { name: '번호 고치기', exact: true })
		.or(p.getByRole('link', { name: '번호 고치기', exact: true }));
export const nicknameField = (p: Page) => p.getByLabel('닉네임', { exact: true });
export const nicknameConfirm = (p: Page) => p.getByRole('button', { name: '이 이름으로 남기기', exact: true });
/** 닉네임 짓기의 "다른 얼굴"(flows 4-B, flow-01-entry.md 5-1) */
export const otherFace = (p: Page) => p.getByRole('button', { name: '다른 얼굴', exact: true });
export const alertWith = (p: Page) => p.getByRole('alert').filter({ hasText: /\S/ });

// --- 사람 아이콘(닉네임 짓기 화면의 얼굴) ---
// 화면 낭독 이름: flow-01-entry.md "사람 아이콘"(장면 role="img", "내 사람 아이콘: …"),
// person-icon-parts.md 4절 lookWords("머리색 머리 모양 머리, 모자 색 모자, 장신구 색 장신구, 옷 색 옷, 목도리 색 목도리", 피부는 말하지 않음).
// 이름 전체는 단정하지 않는다. 그 아이콘의 "머리색 머리 모양 머리"와 "옷 색 옷"이 순서대로 들어 있는지만 본다.
export const HAIR_COLOR_WORDS = ['검은', '갈색', '밤빛', '금빛', '회색', '빨간', '파란', '분홍'] as const;
export const HAIR_STYLE_WORDS = ['짧은', '긴', '단발', '양갈래'] as const;
export const CLOTH_WORDS = ['빨간', '파란', '초록', '노란', '보라', '주황', '분홍', '크림색'] as const;
export const HEADWEAR_WORDS = ['', '털모자', '귀마개', '베레모', '리본'] as const;

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** 이 아이콘의 낭독 이름에 들어갈 말 두 개 */
export function faceWords(icon: Icon): { hair: string; outfit: string } {
	return {
		hair: `${HAIR_COLOR_WORDS[icon.hair_color] ?? '?'} ${HAIR_STYLE_WORDS[icon.hair_style] ?? '?'} 머리`,
		outfit: `${CLOTH_WORDS[icon.outfit_color] ?? '?'} 옷`
	};
}

/** 이 아이콘을 그린 얼굴(role="img", 이름에 그 아이콘의 머리·옷 말) */
export function faceOf(p: Page, icon: Icon): Locator {
	const w = faceWords(icon);
	return p.getByRole('img', { name: new RegExp(`${esc(w.hair)}.*${esc(w.outfit)}`) });
}

/** 닉네임 짓기 화면이 받은 첫 후보 묶음의 첫 아이콘(후보 요청이 올 때까지 기다린다) */
export async function firstCandidate(api: FakeApi): Promise<Icon> {
	await expect.poll(() => api.servedBatches.length, 'POST /me/icon-candidates 200').toBeGreaterThan(0);
	const icon = api.servedBatches[0]?.[0];
	if (!icon) throw new Error('후보가 비었다');
	return icon;
}

/** 초대 링크를 열고 마당(트리 버튼)이 보일 때까지 */
export async function openYard(page: Page, path = YARD_PATH): Promise<void> {
	await page.goto(path);
	await expect(tree(page)).toBeVisible();
}

/** 트리를 눌러 질문 시트를 연다. 마당 위 말풍선이 있으면 말풍선 위를 누른다(누름이 트리로 지나간다, flow-01 "흐름과 탭 수"). */
export async function openSheet(page: Page): Promise<void> {
	await tree(page).click({ force: true });
	await expect(questionSheet(page)).toBeVisible();
}

/** 질문 시트에서 질문 줄을 눌러 종이 글쓰기를 연다 */
export async function openWriter(page: Page, q: Question = first()): Promise<void> {
	if (!(await questionSheet(page).isVisible())) await openSheet(page);
	await writeRow(page, q).click();
	await expect(paper(page)).toBeVisible();
}

/** 걸기 → 로그인 시트 → 번호 → 인증번호까지(인증번호 칸이 보이는 데까지) */
export async function goToOtp(page: Page): Promise<void> {
	await hangButton(page).click();
	await phoneLogin(page).click();
	await expect(phoneField(page)).toBeVisible();
	await phoneField(page).pressSequentially(PHONE_DIGITS);
	await requestCode(page).click();
	await expect(otpField(page)).toBeVisible();
}

export async function typeOtp(page: Page, code: string): Promise<void> {
	await otpField(page).pressSequentially(code);
}

export function first(): Question {
	const q = QUESTIONS[0];
	if (!q) throw new Error('질문이 없다');
	return q;
}

export function second(): Question {
	const q = QUESTIONS[1];
	if (!q) throw new Error('질문이 없다');
	return q;
}

export function afterRevealQuestion(): Question {
	const q = QUESTIONS.find((x) => x.answer_phase === 'after_reveal');
	if (!q) throw new Error('공개 뒤 질문이 없다');
	return q;
}

/** 기기 저장소 전체를 글로(localStorage, sessionStorage, document.cookie, IndexedDB, Cache Storage) */
export async function dumpDeviceStorage(page: Page): Promise<string> {
	return page.evaluate(async () => {
		const parts: string[] = [];
		for (const store of [localStorage, sessionStorage]) {
			for (let i = 0; i < store.length; i += 1) {
				const k = store.key(i);
				if (k !== null) parts.push(`${k}=${store.getItem(k) ?? ''}`);
			}
		}
		parts.push(`cookie=${document.cookie}`);
		const dbs = (await indexedDB.databases?.()) ?? [];
		for (const info of dbs) {
			if (!info.name) continue;
			const name = info.name;
			const db = await new Promise<IDBDatabase>((res, rej) => {
				const r = indexedDB.open(name);
				r.onsuccess = () => res(r.result);
				r.onerror = () => rej(new Error('idb'));
			});
			for (const storeName of Array.from(db.objectStoreNames)) {
				const all = await new Promise<unknown[]>((res) => {
					const r = db.transaction(storeName).objectStore(storeName).getAll();
					r.onsuccess = () => res(r.result as unknown[]);
					r.onerror = () => res([]);
				});
				parts.push(`idb:${name}/${storeName}=${JSON.stringify(all)}`);
			}
			db.close();
		}
		if (typeof caches !== 'undefined') {
			for (const key of await caches.keys()) {
				const c = await caches.open(key);
				for (const req of await c.keys()) {
					const res = await c.match(req);
					parts.push(`cache:${req.url}=${res ? await res.text() : ''}`);
				}
			}
		}
		return parts.join('\n');
	});
}

export async function draftKeys(page: Page): Promise<string[]> {
	return page.evaluate(() => {
		const out: string[] = [];
		for (let i = 0; i < localStorage.length; i += 1) {
			const k = localStorage.key(i);
			if (k?.startsWith('draft:')) out.push(k);
		}
		return out;
	});
}

/** 화면 전체 글(보이는 글 + 입력칸 값 + 속성까지 담은 HTML) */
export async function wholeDom(page: Page): Promise<string> {
	return page.evaluate(() => {
		const values = Array.from(
			document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input, textarea')
		).map((el) => el.value);
		return `${document.documentElement.outerHTML}\n${values.join('\n')}`;
	});
}

export async function visibleText(page: Page): Promise<string> {
	return page.evaluate(() => document.body.innerText);
}

/** 화면에 자리표시자 속성이 있는 요소 수 */
export async function placeholderCount(page: Page): Promise<number> {
	return page.locator('[placeholder]').count();
}

/** 탭 수 세기(명세 flows 1-A "탭 수": 트리(1) → 질문 줄(2) → 걸기(3), 글 입력·로그인 입력은 세지 않는다) */
export class TapCounter {
	count = 0;
	async tap(target: Locator): Promise<void> {
		this.count += 1;
		await target.click();
	}
	async tapAt(page: Page, x: number, y: number): Promise<void> {
		this.count += 1;
		await page.touchscreen.tap(x, y);
	}
}

/** 계약 경로 틀 key("METHOD /path")의 첫 호출 순번. 없으면 -1 */
export function firstCallIndex(api: FakeApi, key: string): number {
	return api.calls.findIndex((c) => routeKey(c.method, c.path) === key);
}
