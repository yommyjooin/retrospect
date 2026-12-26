// 흐름 01 화면을 따라가는 손잡이. 셀렉터는 역할·이름·명세의 입력 속성만 쓴다(README "구현이 맞춰야 할 공개 이름").
import { expect, type Locator, type Page } from '@playwright/test';
import { installClock } from '../clock';
import { nameFromAriaSnapshot } from './aria-name';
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
/** 내 답이 있는 질문 줄. #479 뒤 누르면 내 답 읽기가 열린다: 이름 "{질문}, 내 답 보기"(docs/content/my-answer-read-edit-copy.md 6) */
export const myAnswerRow = (p: Page, q: Question) =>
	questionSheet(p).getByRole('button', {
		name: `${q.text}, 내 답 보기`,
		exact: true
	});
export const paper = (p: Page) => p.locator('textarea');
/** 앞 판 내 답 읽기 머리의 [고치기](#479, 문구 8a). 12-22 #691 "답화면 A1"로 없앴다. 없음을 보는 데만 쓴다 */
export const editButton = (p: Page) => p.getByRole('button', { name: '고치기', exact: true });
/** 내 답 읽기의 글 칸: 입력칸(textarea) 또는 읽기 글 칸(role=article "내 답", design/current/my-answer-479.md 1절) */
export const myAnswerTextBox = (p: Page) =>
	p
		.locator('textarea')
		.or(p.getByRole('article', { name: '내 답', exact: true }))
		.first();
/**
 * #479 #691: "내 답" 줄·칩을 눌러 내 답 읽기를 열고 글 칸을 짧게 한 번 눌러 내 답 고치기(바뀐 글 없음)로 간다
 * (03 "글 칸을 눌러 고치기"). 입력칸에 포커스가 오고 쓸 수 있게 될 때까지 기다린다.
 * 바뀐 글이 생기기 전에는 머리 알약이 없다. 글을 바꾸면 머리 알약은 "저장"이다(보이는 답도, Q3-691a B).
 */
/** 글쓰기 글 칸의 글(입력칸이면 값, 읽기 글 칸이면 보이는 글)이 text다. 내 답 읽기·고치기 어느 쪽이든 받는다(12-22 #691) */
export async function expectMyAnswerText(page: Page, text: string): Promise<void> {
	await expect(myAnswerTextBox(page)).toBeVisible();
	await expect
		.poll(() =>
			myAnswerTextBox(page).evaluate((el) =>
				(el instanceof HTMLTextAreaElement ? el.value : (el as HTMLElement).innerText).trim()
			)
		)
		.toBe(text.trim());
}
export async function openMyAnswerEditor(page: Page, row: Locator): Promise<void> {
	await row.click();
	await myAnswerTextBox(page).click();
	await expect(paper(page)).toBeFocused();
	await expect(paper(page)).toBeEditable();
}
/** 글쓰기 머리의 주 버튼. 동사는 "남기기"(12-06 3차) */
export const leaveButton = (p: Page) => p.getByRole('button', { name: '남기기', exact: true });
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
/** 0:00 뒤에만 나타나는 다시 받기 버튼의 이름(flows 4 화면 순서 3, 12-11 #290) */
export const RESEND_LABEL = '인증번호 다시 받기';
/** 12-06 8차 15: 0:00 칸 오류 */
export const EXPIRED_LINE = '인증번호를 다시 받아 주세요.';
/** "번호 고치기" 버튼·링크. 12-11 #290으로 없앴다. 없음을 보는 데만 쓴다 */
export const fixNumber = (p: Page) =>
	p
		.getByRole('button', { name: '번호 고치기', exact: true })
		.or(p.getByRole('link', { name: '번호 고치기', exact: true }));
/** "번호 고치기"라는 글이 든 보이는 요소(버튼·링크·상황 문구 줄 꼬리 모두) */
export const fixNumberText = (p: Page) => p.getByText('번호 고치기').filter({ visible: true });
/** 인증번호 단계 머리 ←(12-11 #290). 읽는 이름은 docs/content/otp-header-back-copy.md "정함" */
export const backToPhone = (p: Page) => p.getByRole('button', { name: '번호 입력으로 돌아가기', exact: true });

/** start에 포커스를 두고 Tab을 count번 눌러, 포커스가 간 요소마다 aria-label과 글을 모은다 */
export async function tabStops(page: Page, start: Locator, count = 12): Promise<string[]> {
	await start.focus();
	const out: string[] = [];
	for (let i = 0; i < count; i += 1) {
		await page.keyboard.press('Tab');
		out.push(
			await page.evaluate(() => {
				const el = document.activeElement;
				if (!el || el === document.body) return '';
				return `${el.getAttribute('aria-label') ?? ''} ${(el.textContent ?? '').trim()}`;
			})
		);
	}
	return out;
}

/** 다시 받기 숨김(flows 4 "다시 받기와 머리 ←" 상태 이름): 버튼·링크가 접근성 트리에 없고, 보이는 글도 없고, 탭 순서에도 없다.
 * 꺼진 버튼("다시 받기 0:42")도 없어야 한다. */
export async function expectResendHidden(page: Page, where: string): Promise<void> {
	await expect(resend(page), `${where}: 다시 받기 버튼·링크 없음`).toHaveCount(0);
	await expect(page.getByText(/다시 받기/).filter({ visible: true }), `${where}: "다시 받기" 글 없음`).toHaveCount(0);
	const stops = await tabStops(page, otpField(page));
	expect(
		stops.filter((s) => s.includes('다시 받기')),
		`${where}: 탭 순서에 다시 받기 없음`
	).toEqual([]);
}

/** 다시 받기 보임: 누를 수 있는 버튼 "인증번호 다시 받기" 하나 */
export async function expectResendShown(page: Page, where: string): Promise<void> {
	const b = page.getByRole('button', { name: RESEND_LABEL, exact: true });
	await expect(b, `${where}: "${RESEND_LABEL}" 버튼`).toHaveCount(1);
	await expect(b, `${where}: 보임`).toBeVisible();
	await expect(b, `${where}: 켜짐`).toBeEnabled();
}
export const nicknameField = (p: Page) => p.getByLabel('닉네임', { exact: true });
export const nicknameConfirm = (p: Page) =>
	p.getByRole('button', { name: '이 이름으로 남기기', exact: true });
/** 닉네임 짓기의 "다른 얼굴"(flow-01-entry.md 5-1, web-client-scene.md 3-3).
 * 짧은 후보 429 동안은 버튼 안에 남은 시간이 붙는다("다른 얼굴 0:42", 12-07 2차 47). 평소 이름이 정확히 "다른 얼굴"인지는
 * profile.e2e.ts 첫 테스트와 nickname-face.e2e.ts 짧은 429 테스트가 따로 본다. */
export const otherFace = (p: Page) => p.getByRole('button', { name: /^다른 얼굴(\s*\d{1,2}:\d{2})?$/ });

// --- 정한 한 줄(12-06 8차 27·28). 12-07 2차로 로그인·닉네임 단계 칸 아래 오류에도 쓴다 ---
/** 27번: 요청이 응답을 받지 못함(끊김) */
export const NO_RESPONSE_LINE = '와이파이나 데이터를 확인하고 다시 시도해 주세요.';
/** 28번: 그 밖(5xx 등) */
export const SERVER_LINE = '잠시 뒤에 다시 시도해 주세요.';
/** 12-07 2차가 없앤 옛 임시 문구 */
export const OLD_CUT_LINE = '연결이 잠깐 끊겼어요';
/** 앞뒤 공백 말고는 글이 정확히 이것 */
export const exactly = (t: string) => new RegExp(`^\\s*${escapeRe(t)}\\s*$`);
/** 글이 정확히 이것인 role=alert(칸 아래 오류) */
export const alertExactly = (p: Page, text: string) => p.getByRole('alert').filter({ hasText: exactly(text) });

/** 이 뒤에 role=status·role=alert·aria-live 요소에 새로 나타난 글을 나타난 차례대로 모은다(토스트·스크린리더 알림).
 * 부르기 전에 이미 있던 글은 세지 않는다. 돌려준 함수가 지금까지 모은 글을 준다. */
export async function recordAnnouncements(page: Page): Promise<() => Promise<string[]>> {
	await page.evaluate(() => {
		const sel = '[role="status"], [role="alert"], [aria-live]';
		const norm = (el: Element) => (el.textContent ?? '').replace(/\s+/g, ' ').trim();
		const before = new Set(Array.from(document.querySelectorAll(sel)).map(norm));
		const seen: string[] = [];
		(window as unknown as { __flow01Announced: string[] }).__flow01Announced = seen;
		const grab = () => {
			for (const el of Array.from(document.querySelectorAll(sel))) {
				const t = norm(el);
				if (t !== '' && !before.has(t) && !seen.includes(t)) seen.push(t);
			}
		};
		new MutationObserver(grab).observe(document.body, {
			subtree: true,
			childList: true,
			characterData: true,
			attributes: true
		});
	});
	return () => page.evaluate(() => (window as unknown as { __flow01Announced: string[] }).__flow01Announced.slice());
}
/** 닉네임 짓기의 큰 사람 그림: role="img", 이름에 부위 말(… 머리, … 옷)이 든다(person-icon-parts.md 4절 낭독 이름) */
export const faceImg = (p: Page) => p.getByRole('img', { name: /머리.*옷/ });
/** 로그인 전·남기기 전 눈길 위 뒷모습 사람 버튼(flow-01-entry.md "가린 사람", web-client-scene.md 4-4) */
export const waitingPeople = (p: Page) => p.getByRole('button', { name: '기다리는 사람', exact: true });
export const alertWith = (p: Page) => p.getByRole('alert').filter({ hasText: /\S/ });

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

/** 12-24 #737 F4(flows 03 "남긴 뒤 가는 곳"): 로그인·닉네임 짓기를 거쳐 남긴 뒤도 글쓰기만 닫히고 질문 시트가 보인다 */
export async function expectOnSheet(page: Page): Promise<void> {
	await expect(paper(page)).toBeHidden();
	await expect(questionSheet(page), '남긴 뒤 질문 시트에 머문다(#737 F4)').toBeVisible();
}

/** 위에 이어 뒤로 한 번: 시트가 닫혀 마당이다 */
export async function expectOnSheetThenBackToYard(page: Page): Promise<void> {
	await expectOnSheet(page);
	await page.evaluate(() => history.back());
	await expect(questionSheet(page)).toHaveCount(0);
	await expect(tree(page)).toBeVisible();
}

/** 질문 시트에서 질문 줄을 눌러 종이 글쓰기를 연다 */
export async function openWriter(page: Page, q: Question = first()): Promise<void> {
	if (!(await questionSheet(page).isVisible())) await openSheet(page);
	await writeRow(page, q).click();
	await expect(paper(page)).toBeVisible();
}

/** 남기기 → 로그인 시트 → 번호 → 인증번호까지(인증번호 칸이 보이는 데까지) */
export async function goToOtp(page: Page): Promise<void> {
	await leaveButton(page).click();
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

/** 탭 수 세기(명세 flows 1-A "탭 수": 트리(1) → 질문 줄(2) → 남기기(3), 글 입력·로그인 입력은 세지 않는다) */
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

// --- 사람 아이콘(person-icon-parts.md 1·4·5절) ---
// 화면 낭독 이름: person-icon-parts.md 4절 lookWords("머리색 머리 모양 머리, 모자 색 모자, 장신구 색 장신구, 옷 색 옷, 목도리 색 목도리").
// 없음인 부위는 말하지 않고 피부는 말하지 않는다. 앞머리("내 사람 아이콘:" 등)와 목도리는 단정하지 않는다
// (목도리를 두를지는 시즌 테마, 닉네임 짓기 화면의 테마 기본값이 문서에 없다). 그래서 "머리 → 모자 → 장신구 → 옷"까지를 본다.
export const HAIR_COLOR_WORDS = ['검은', '갈색', '밤빛', '금빛', '회색', '빨간', '파란', '분홍'] as const;
export const HAIR_STYLE_WORDS = ['짧은', '긴', '단발', '양갈래'] as const;
export const HEADWEAR_WORDS = ['', '털모자', '귀마개', '베레모', '리본'] as const;
export const ACCESSORY_WORDS = ['', '안경'] as const;
export const CLOTH_WORDS = ['빨간', '파란', '초록', '노란', '보라', '주황', '분홍', '크림색'] as const;

/** 낭독 이름의 앞부분(머리 → 모자 → 장신구 → 옷) */
export function lookWordsUpToOutfit(i: Icon): string {
	const parts = [`${HAIR_COLOR_WORDS[i.hair_color] ?? '?'} ${HAIR_STYLE_WORDS[i.hair_style] ?? '?'} 머리`];
	if (i.headwear !== 0) parts.push(`${CLOTH_WORDS[i.headwear_color] ?? '?'} ${HEADWEAR_WORDS[i.headwear] ?? '?'}`);
	if (i.accessory !== 0) parts.push(`${CLOTH_WORDS[i.accessory_color] ?? '?'} ${ACCESSORY_WORDS[i.accessory] ?? '?'}`);
	parts.push(`${CLOTH_WORDS[i.outfit_color] ?? '?'} 옷`);
	return parts.join(', ');
}

export const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** 이 아이콘을 그린 얼굴(role="img", 이름에 그 아이콘의 낭독 이름 앞부분이 든다) */
export function faceOf(p: Page, icon: Icon): Locator {
	return p.getByRole('img', {
		name: new RegExp(escapeRe(lookWordsUpToOutfit(icon)))
	});
}

/** 지금 보이는 큰 얼굴(하나)이 이 아이콘인가(낭독 이름으로) */
export async function expectFace(page: Page, icon: Icon): Promise<void> {
	await expect(faceImg(page)).toHaveAccessibleName(new RegExp(escapeRe(lookWordsUpToOutfit(icon))));
}

/** 색 목록(person-icon-parts.md 5절). 대문자 #RRGGBB */
export const SKIN_HEX = ['#F7DCC4', '#EFC29C', '#D29A6C', '#A86A40', '#6F4327'];
export const HAIR_HEX = [
	'#231915',
	'#5A2A2A',
	'#C47A2C',
	'#E3C46A',
	'#9A9AA6',
	'#A8302A',
	'#3B4BA8',
	'#EE7A96'
];
export const CLOTH_HEX = [
	'#D7263D',
	'#2F6FB5',
	'#2E7D4A',
	'#F5C842',
	'#8E5BB5',
	'#FF8A1F',
	'#F7B6C8',
	'#F2E3C6'
];

/** 요소를 찍어 색값(#RRGGBB)마다 픽셀 수를 센다. 정수 배율 그림은 칸 색이 그대로 나온다. */
export async function colorCounts(page: Page, target: Locator): Promise<Map<string, number>> {
	const png = await target.screenshot({ animations: 'disabled' });
	const counts = await page.evaluate(async (b64) => {
		const img = new Image();
		img.src = `data:image/png;base64,${b64}`;
		await img.decode();
		const c = document.createElement('canvas');
		c.width = img.width;
		c.height = img.height;
		const ctx = c.getContext('2d');
		if (!ctx) return [] as [string, number][];
		ctx.drawImage(img, 0, 0);
		const d = ctx.getImageData(0, 0, c.width, c.height).data;
		const m = new Map<string, number>();
		for (let k = 0; k < d.length; k += 4) {
			if ((d[k + 3] ?? 0) < 255) continue;
			const hex =
				`#${[d[k], d[k + 1], d[k + 2]].map((x) => (x ?? 0).toString(16).padStart(2, '0')).join('')}`.toUpperCase();
			m.set(hex, (m.get(hex) ?? 0) + 1);
		}
		return [...m.entries()];
	}, png.toString('base64'));
	return new Map(counts);
}

/** 요소의 접근 가능한 이름(aria 스냅샷의 첫 줄에서). 콜론·따옴표가 든 이름도 읽는다(aria-name.ts). 형식을 모르면 던진다 */
export async function accessibleName(target: Locator): Promise<string> {
	return nameFromAriaSnapshot(await target.ariaSnapshot());
}

/**
 * 공개 전 시즌을 날짜에 기대지 않고 보는 고정 시각(#717). 가짜 API의 기본 공개일(nextChristmas)은 실제 날짜로 정해져
 * 서울 12-23부터는 다음 해 12월 25일이 되고, 그러면 화면 날짜는 0-16 규칙으로 "2027년 12월 25일"이 된다.
 * 그래서 공개일 글자를 보는 시험은 기기 시계와 공개일을 함께 고정한다: 기기 서울 2026-12-20 12:00, 공개일 서울 2026-12-25 0시(같은 해).
 */
export const BEFORE_REVEAL_NOW = '2026-12-20T12:00:00+09:00';
export const SAME_YEAR_REVEAL_AT = '2026-12-25T00:00:00+09:00';

/**
 * installApi 옵션에 펼쳐 넣는 공개 전 고정(#717 Q1-717a): 공개일과 가짜 서버 시계(기기와 같은 BEFORE_REVEAL_NOW).
 * 초대 말풍선 본문은 서버가 준 단계로 공개 전·후를 가른다(01-entry 화면 순서 2). 서버 시계를 실제 시각에 두면
 * 실제 날짜가 공개일을 넘을 때 가짜 서버가 공개 후로 바뀌어 본문이 달라진다.
 */
export const SAME_YEAR_BEFORE_REVEAL = {
	revealAt: SAME_YEAR_REVEAL_AT,
	clock: () => new Date(BEFORE_REVEAL_NOW)
} as const;

/** 기기 시계를 time에서 흐르게 둔다(page.clock.install). 페이지를 열기 전에 부른다 */
export async function pinDeviceClock(page: Page, time: string = BEFORE_REVEAL_NOW): Promise<void> {
	await installClock(page, { time: new Date(time) });
}
