// 웹 첫 주소의 우체통 장면·로그인 버튼·로그인 표시(#120)의 손잡이. 명세: docs/design/flows/landing-120.md.
// 셀렉터는 역할·접근 가능한 이름·확정 문구만 쓴다(README "구현이 맞춰야 할 공개 이름").
// 가짜 API는 ../flow-01c/fake-api.ts를 그대로 쓴다. 차례는 응답을 붙잡았다 놓아 만든다(api.hold).
import { expect, type Locator, type Page, type Request } from '@playwright/test';
import { installClock } from '../clock';
import { API_ORIGIN, type FakeApi, type Reply } from '../flow-01c/fake-api';
import { KAKAO_FAILED, LOGIN_LINE_FOR_CREATE, codeLink, dialog, exactly } from '../flow-01c/helpers';
import { LANDING_TITLE, landingParts, sheetParts, type Methods } from '../auth-methods/helpers';

export const ME = 'GET /auth/me';
export const START = 'POST /auth/kakao/start';
export const UNAUTHORIZED: Reply = { status: 401, body: { error: 'unauthorized' } };
export const UNAVAILABLE: Reply = { status: 503, body: { error: 'unavailable' } };
export const CUT: Reply = { status: 0, abort: true };

// --- 장면 ---
export const CAPTIONS = ['같은 질문을 받고', '저마다 답을 적어서', '우체통에 넣어 두면', '정해진 날 같이 열어봐요'] as const;
export const FIRST_CAPTION = CAPTIONS[0];
export const LAST_CAPTION = CAPTIONS[3];
/** 이어진 문장(그림이 있으면 읽기 프로그램만, 접으면 보인다) */
export const STORY = '같은 질문을 받고 저마다 답을 적어서 우체통에 넣어 두면, 정해진 날 같이 열어봐요.';
export const picture = (p: Page) => p.getByRole('button', { name: '장면 다시 보기', exact: true });
export const title = (p: Page) => p.getByRole('heading', { name: LANDING_TITLE, exact: true });

/** 지금 보이는 그림 아래 문장(이어진 문장은 세지 않는다). 겹쳐 바뀌는 동안에는 둘일 수 있다 */
export async function shownCaptions(page: Page): Promise<string[]> {
	return page.evaluate((all: readonly string[]) => {
		const out: string[] = [];
		for (const el of document.querySelectorAll('body *')) {
			if (el.children.length > 0) continue;
			const t = (el.textContent ?? '').replace(/\s+/g, ' ').trim();
			if (!all.includes(t)) continue;
			const r = el.getBoundingClientRect();
			if (r.width <= 2 || r.height <= 2) continue;
			let o = 1;
			let hidden = false;
			for (let n: Element | null = el; n; n = n.parentElement) {
				const cs = getComputedStyle(n);
				if (cs.display === 'none' || cs.visibility === 'hidden') hidden = true;
				o *= Number.parseFloat(cs.opacity || '1');
			}
			if (!hidden && o > 0.5) out.push(t);
		}
		return out;
	}, CAPTIONS);
}

export async function expectCaption(page: Page, caption: string, why: string): Promise<void> {
	await expect.poll(() => shownCaptions(page), { message: `그림 아래 문장: ${why}` }).toEqual([caption]);
}

/** 시계를 멈춘 채 연다. 그 뒤 시간은 page.clock.runFor로만 흐른다(장면, 20초). 페이지를 열기 전에 한 번 부른다 */
export async function freezeClock(page: Page): Promise<void> {
	const now = Date.now();
	await installClock(page, { time: now });
	await page.clock.pauseAt(now + 1_000);
}

/** 앱에 도착한 응답의 뒷일이 끝나게 페이지의 일감을 여러 번 돌린다. 시계를 멈춘 문서에서도 돈다(MessageChannel) */
export async function drain(page: Page): Promise<void> {
	for (let i = 0; i < 5; i += 1) {
		await page.evaluate(async () => {
			for (let n = 0; n < 10; n += 1) {
				await new Promise<void>((r) => {
					const c = new MessageChannel();
					c.port1.onmessage = () => {
						c.port1.close();
						r();
					};
					c.port2.postMessage(0);
				});
			}
		});
	}
}

/** 요청이 끝날 때까지(응답을 다 받음, 끊김, 앱이 그만둠). 이미 끝났으면 바로 돌아온다 */
async function requestEnd(r: Request): Promise<void> {
	const res = await r.response();
	await res?.finished();
}

/**
 * release를 부르고, 그 경로의 요청이 끝난 뒤 뒷일이 끝날 때까지 기다린다.
 * 끝난 사건(requestfinished, requestfailed)을 기다리지 않는다: 화면을 닫아 앱이 요청을 그만두면 그 사건이 듣기 전에 지나간다.
 * 붙잡은 요청의 끝을 본다. 아직 나가지 않은 요청이면(release 뒤에 이어지는 요청) 나갈 때부터 본다
 */
export async function releaseAndDrain(page: Page, path: string, release: () => void): Promise<void> {
	const url = `${API_ORIGIN}${path}`;
	const wanted = (r: Request) => r.url() === url && r.method() !== 'OPTIONS';
	const sent = (await page.requests()).filter(wanted);
	const next = sent.length === 0 ? page.waitForRequest(wanted) : undefined;
	release();
	await Promise.all([...sent, ...(next ? [await next] : [])].map(requestEnd));
	await drain(page);
}

// --- 카카오로 떠나기 ---
export const KAKAO_URL = 'https://kauth.kakao.com/oauth/authorize?client_id=test&state=state-from-server-cookie';
export const STARTED: Reply = { status: 200, body: { authorize_url: KAKAO_URL } };

/** 카카오 주소로 떠나는 이동을 센다. 204로 답해 브라우저가 앞 문서에 남는다(되살아난 앞 화면과 떠난 뒤를 볼 수 있다) */
export async function watchKakaoExit(page: Page): Promise<() => number> {
	let n = 0;
	await page.route('https://kauth.kakao.com/**', async (r) => {
		if (r.request().isNavigationRequest()) n += 1;
		await r.fulfill({ status: 204 });
	});
	return () => n;
}

export const startCalls = (api: FakeApi) => api.callsTo(START).length;

/** 버튼이 꺼졌거나 덮였어도 누른다(아무 일도 없어야 하는 누름) */
export const pressAnyway = (l: Locator) => l.evaluate((el) => (el as HTMLElement).click());

// --- 로그인 버튼이 있는 두 곳(수용 기준 15) ---
export interface Place {
	id: 'landing' | 'sheet';
	path: string;
	parts: (p: Page) => ReturnType<typeof landingParts>;
	/** 카카오 실패 문장 */
	failed: (p: Page) => Locator;
	/** 방법 결과와 상관없이 처음부터 있는 것 */
	expectRest: (p: Page) => Promise<void>;
}

export const PLACES: readonly Place[] = [
	{
		id: 'landing',
		path: '/',
		parts: landingParts,
		failed: (p) => p.getByRole('alert').filter({ hasText: KAKAO_FAILED }),
		expectRest: async (p) => {
			await expect(title(p)).toBeVisible();
			await expect(codeLink(p)).toBeVisible();
		}
	},
	{
		id: 'sheet',
		path: '/seasons/new',
		parts: sheetParts,
		failed: (p) => dialog(p).getByRole('alert').filter({ hasText: KAKAO_FAILED }),
		expectRest: (p) => expect(dialog(p).getByText(exactly(LOGIN_LINE_FOR_CREATE))).toBeVisible()
	}
];

/** 상태표 "기다리는 중" 줄: 카카오만 있고 누를 수 있다 */
export async function expectOnlyKakao(page: Page, place: Place, why: string): Promise<void> {
	const parts = place.parts(page);
	await expect(parts.kakao, `${why}: 카카오`).toBeVisible();
	await expect(parts.kakao, `${why}: 카카오를 누를 수 있다`).toBeEnabled();
	await expectNothingButKakao(page, place, why);
	await place.expectRest(page);
}

/** 번호 버튼, 두 계정 안내, "지금은 로그인할 수 없어요."가 없다 */
export async function expectNothingButKakao(page: Page, place: Place, why: string): Promise<void> {
	const parts = place.parts(page);
	await expect(parts.kakao, `${why}: 카카오`).toHaveCount(1);
	await expect(parts.phone, `${why}: 번호 버튼 없음`).toHaveCount(0);
	await expect(parts.notice, `${why}: 두 계정 안내 없음`).toHaveCount(0);
	await expect(parts.none, `${why}: 꺼짐 문장 없음`).toHaveCount(0);
}

/** 웹 첫 주소 화면이 카카오 버튼과 함께 보인다(번호 버튼은 묻지 않는다) */
export async function expectFirstScreen(page: Page): Promise<void> {
	await expect(title(page)).toBeVisible();
	await expect(landingParts(page).kakao).toBeVisible();
	await expect(landingParts(page).kakao).toBeEnabled();
	await expect(codeLink(page)).toBeVisible();
	expect(new URL(page.url()).pathname).toBe('/');
}

/** 실패 뒤 결과 m의 그림: 켜진 버튼과 실패 문장, 둘 다 꺼짐이면 꺼짐 문장만 */
export async function expectFailedWith(page: Page, place: Place, m: Methods, why: string): Promise<void> {
	const parts = place.parts(page);
	await expect(parts.phone, `${why}: 번호`).toHaveCount(m.phone ? 1 : 0);
	await expect(parts.kakao, `${why}: 카카오`).toHaveCount(m.kakao ? 1 : 0);
	await expect(parts.notice, `${why}: 두 계정 안내`).toHaveCount(m.phone && m.kakao ? 1 : 0);
	await expect(parts.none, `${why}: 꺼짐 문장`).toHaveCount(!m.phone && !m.kakao ? 1 : 0);
	await expect(place.failed(page), `${why}: 실패 문장`).toHaveCount(m.phone || m.kakao ? 1 : 0);
	if (m.kakao) await expect(parts.kakao, `${why}: 다시 누를 수 있다`).toBeEnabled();
}
