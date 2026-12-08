// 흐름 02 인수 테스트의 가짜 API(이슈 #168). 서버를 띄우지 않고 page.route로 계약 모양의 응답을 준다.
// 계약: docs/architecture/contracts/auth.md("웹 세션"), seasons.md(InviteSeason), answers.md(시즌 요약, 답 목록, 답 작성, PATCH /answers/{answer_id}).
// 서버 계약이 아직 없는 동작은 이슈 #168 결정 댓글(PM 12-07)의 임시 이름을 쓴다:
//   - 나만 보기(C-168a): AnswerItem.is_private: bool(내 답에서만 true). PATCH /answers/{answer_id} 요청 {"body"?: str, "private"?: bool}.
//     나만 보기 = {"private": true}, 나만 보는 답 저장 = {"body"}(나만 보는 채로), 다시 남기기 = {"body", "private": false}. 성공 200 {"answer": AnswerItem}.
//   - 새 답 반짝임(C-168b): GET /invites/{code}/summary 응답의 summary.has_new_answers: bool(숫자 없음).
// MSW에 기대지 않는다: 운영과 같은 빌드(데모 경로만 켠 build-demo/)에서 브라우저의 실제 fetch를 가로챈다.
import { randomUUID } from 'node:crypto';
import type { Page, Route } from '@playwright/test';
import {
	API_ORIGIN,
	CODE,
	SAVED_ICON,
	candidateBatch,
	isWebRequest,
	nextChristmas,
	nicknameKey,
	normalizeInviteCode,
	otherIcon,
	routeKey,
	type Call,
	type Icon,
	type Question,
	type Reply
} from '../flow-01/fake-api';

export { API_ORIGIN, CODE, otherIcon, routeKey, type Call, type Icon, type Question, type Reply };

export const CODE_NORMAL = '7K3MQ9TD';

/** 새 UUID(테스트 데이터용) */
export const newId = (): string => randomUUID();

/** AnswerItem(answers 계약) + 임시 이름 is_private(#168 C-168a). 키는 정확히 이것뿐이다. */
export interface AnswerItem {
	id: string;
	question_id: string;
	author_nickname: string;
	author_icon: Icon;
	created_at: string;
	body: string | null;
	is_mine: boolean;
	is_private: boolean;
}

export const ANSWER_ITEM_KEYS = [
	'id',
	'question_id',
	'author_nickname',
	'author_icon',
	'created_at',
	'body',
	'is_mine',
	'is_private'
] as const;

/** 흐름 02 질문. 글에 숫자가 없다(화면의 개수·진행 표시 검사가 질문 글에 걸리지 않게). 마지막은 공개일 질문(공개 전 시트에 없음). */
export const QUESTIONS: Question[] = [
	{
		id: randomUUID(),
		position: 1,
		text: '올해 나를 가장 많이 웃게 한 것은 무엇인가요?',
		answer_phase: 'before_reveal'
	},
	{
		id: randomUUID(),
		position: 2,
		text: '요즘 아침마다 하는 작은 일은 무엇인가요?',
		answer_phase: 'before_reveal'
	},
	{
		id: randomUUID(),
		position: 3,
		text: '다가올 해에 배워 보고 싶은 것은 무엇인가요?',
		answer_phase: 'before_reveal'
	},
	{
		id: randomUUID(),
		position: 4,
		text: '공개일 질문: 오늘 받은 선물은 무엇인가요?',
		answer_phase: 'after_reveal'
	}
];

export const BEFORE_REVEAL = QUESTIONS.filter((q) => q.answer_phase === 'before_reveal');

export function q(i: number): Question {
	const x = BEFORE_REVEAL[i];
	if (!x) throw new Error(`공개 전 질문 ${i}번이 없다`);
	return x;
}

export const DEFAULT_TITLE = '우리들의 크리스마스';

export interface MineSeed {
	/** 공개 전 질문 차례(BEFORE_REVEAL의 번호) */
	question: number;
	body: string;
	private?: boolean;
}

export interface FakeApiOptions {
	/** 시작할 때 세션이 있다(기본 true: 흐름 02의 사람은 모두 로그인한 사람이다, 시안 "설정") */
	loggedIn?: boolean;
	/** 로그인한 계정의 닉네임(null이면 닉네임 짓기 전). 기본 '털실' */
	nickname?: string | null;
	/** 이미 남긴 내 답(나만 보는 답 포함) */
	mine?: MineSeed[];
	/** 다른 함께한 사람 닉네임(시즌 요약 participants, 아이콘은 otherIcon) */
	others?: string[];
	/** summary.has_new_answers(#168 임시 이름). 기본 false */
	hasNewAnswers?: boolean;
	/** 시즌 이름 */
	title?: string;
	/** InviteSeason.people_count를 덮는다(기본: 함께한 사람 수) */
	peopleCount?: number;
	/** 계약을 어긴 서버: 공개 전인데 답 목록에 남의 답 행을 준다. 비밀 지킴 검사에만 쓴다 */
	contractBreakingOthers?: AnswerItem[];
}

/** "METHOD /path" 하나를 덮어쓴다. undefined를 돌려주면 기본 동작. */
export type Override = (call: Call, api: FakeApi) => Reply | undefined | Promise<Reply | undefined>;

const STATE_CHANGING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export class FakeApi {
	readonly calls: Call[] = [];
	readonly overrides = new Map<string, Override>();
	loggedIn: boolean;
	nickname: string | null;
	icon: Icon | null;
	hasNewAnswers: boolean;
	title: string;
	peopleCountOverride: number | undefined;
	readonly userId = randomUUID();
	readonly revealAt = nextChristmas();
	readonly questions: Question[] = QUESTIONS;
	readonly mine: AnswerItem[] = [];
	readonly others: string[];
	readonly leaked: AnswerItem[];

	constructor(o: FakeApiOptions = {}) {
		this.loggedIn = o.loggedIn ?? true;
		this.nickname = o.nickname === undefined ? '털실' : o.nickname;
		this.icon = this.nickname === null ? null : SAVED_ICON;
		this.hasNewAnswers = o.hasNewAnswers ?? false;
		this.title = o.title ?? DEFAULT_TITLE;
		this.peopleCountOverride = o.peopleCount;
		this.others = o.others ?? [];
		this.leaked = o.contractBreakingOthers ?? [];
		for (const [n, m] of (o.mine ?? []).entries()) {
			if (this.nickname === null || this.icon === null) throw new Error('닉네임 없는 계정은 답이 없다(계약)');
			this.mine.push({
				id: randomUUID(),
				question_id: q(m.question).id,
				author_nickname: this.nickname,
				author_icon: this.icon,
				created_at: new Date(Date.now() - (10 - n) * 60_000).toISOString(),
				body: m.body,
				is_mine: true,
				is_private: m.private ?? false
			});
		}
	}

	on(key: string, fn: Override): this {
		this.overrides.set(key, fn);
		return this;
	}

	callsTo(key: string): Call[] {
		return this.calls.filter((c) => routeKey(c.method, c.path) === key);
	}

	/** 내 답(질문으로) */
	mineFor(question: Question): AnswerItem | undefined {
		return this.mine.find((a) => a.question_id === question.id);
	}

	/** 참여자: 답이 하나 이상(나만 보는 답도 든다, flows 0-1 Q0-4) */
	isParticipant(): boolean {
		return this.mine.length > 0;
	}

	/** 함께한 사람: 다른 사람 + 답이 있는 나. 순서는 nickname_key 코드 포인트 오름차순(answers 계약) */
	participants(): { nickname: string; icon: Icon; is_me: boolean }[] {
		const out = this.others.map((nickname, n) => ({
			nickname,
			icon: otherIcon(n),
			is_me: false
		}));
		if (this.isParticipant() && this.nickname !== null && this.icon !== null) {
			out.push({ nickname: this.nickname, icon: this.icon, is_me: true });
		}
		return out.sort((a, b) => (nicknameKey(a.nickname) < nicknameKey(b.nickname) ? -1 : 1));
	}

	season() {
		return {
			invite_code: CODE,
			title: this.title,
			theme: null,
			object_type: 'tree',
			reveal_at: this.revealAt,
			questions: this.questions,
			people_count: this.peopleCountOverride ?? this.participants().length,
			owner_nickname: null
		};
	}

	summaryBody() {
		return {
			season: this.season(),
			viewer: { is_owner: false, is_participant: this.isParticipant() },
			summary: this.isParticipant()
				? {
						questions: this.questions.map((x) => ({
							question_id: x.id,
							has_mine: this.mine.some((a) => a.question_id === x.id)
						})),
						participants: this.participants(),
						has_new_answers: this.hasNewAnswers
					}
				: null
		};
	}

	private unauthorized(): Reply {
		return {
			status: 401,
			body: { error: 'unauthorized' },
			headers: { 'www-authenticate': 'Bearer' }
		};
	}

	/** 계약의 기본 동작 */
	defaultReply(call: Call): Reply {
		const key = routeKey(call.method, call.path);
		const code = inviteCodeOf(call.path);
		// CSRF(auth 계약 "웹 세션"): 쿠키 세션의 상태 바꾸는 요청은 Origin과 X-Client: web이 있어야 한다.
		if (
			this.loggedIn &&
			STATE_CHANGING.has(call.method) &&
			!key.startsWith('POST /auth/otp/') &&
			call.headers['authorization'] === undefined &&
			(!isWebRequest(call) || !call.headers['origin'] || call.headers['origin'] === 'null')
		) {
			return { status: 403, body: { error: 'forbidden' } };
		}
		switch (key) {
			case 'GET /auth/me':
				return this.loggedIn
					? {
							status: 200,
							body: { user: { id: this.userId, phone: '010-****-5678' } }
						}
					: this.unauthorized();
			case 'GET /me/nickname':
				return this.loggedIn ? { status: 200, body: { nickname: this.nickname } } : this.unauthorized();
			case 'GET /me/profile':
				return this.loggedIn
					? {
							status: 200,
							body: {
								nickname: this.nickname,
								icon: this.icon,
								nickname_changeable_at: null
							}
						}
					: this.unauthorized();
			case 'POST /me/icon-candidates':
				return this.loggedIn ? { status: 200, body: { candidates: candidateBatch(0) } } : this.unauthorized();
			case 'GET /invites/{code}':
				return code === CODE_NORMAL
					? { status: 200, body: { season: this.season() } }
					: { status: 404, body: { error: 'not_found' } };
			case 'GET /invites/{code}/summary':
				if (!this.loggedIn) return this.unauthorized();
				return code === CODE_NORMAL
					? { status: 200, body: this.summaryBody() }
					: { status: 404, body: { error: 'not_found' } };
			case 'GET /invites/{code}/answers': {
				if (!this.loggedIn) return this.unauthorized();
				if (code !== CODE_NORMAL) return { status: 404, body: { error: 'not_found' } };
				if (!this.isParticipant()) return { status: 200, body: { answers: [], next_cursor: null } };
				const qid = new URL(call.url).searchParams.get('question_id');
				// 공개 전: 보는 계정의 답만(answers 계약). leaked는 계약을 어긴 서버를 흉내 낼 때만 있다.
				const all = [...this.mine, ...this.leaked]
					.filter((a) => qid === null || a.question_id === qid)
					.sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id));
				return { status: 200, body: { answers: all, next_cursor: null } };
			}
			case 'POST /invites/{code}/answers': {
				if (!this.loggedIn) return this.unauthorized();
				if (code !== CODE_NORMAL) return { status: 404, body: { error: 'not_found' } };
				const b = call.body as { question_id?: unknown; body?: unknown } | null;
				if (b === null || typeof b !== 'object' || Array.isArray(b)) {
					return { status: 400, body: { error: 'invalid_body' } };
				}
				if (this.nickname === null || this.icon === null) {
					return { status: 409, body: { error: 'nickname_required' } };
				}
				const question = this.questions.find((x) => x.id === b.question_id);
				if (!question) return { status: 400, body: { error: 'invalid_question' } };
				const text = typeof b.body === 'string' ? b.body.trim() : '';
				if (text.length < 1 || [...text].length > 2000) {
					return { status: 400, body: { error: 'invalid_answer_body' } };
				}
				if (question.answer_phase === 'after_reveal') {
					return { status: 409, body: { error: 'question_not_open' } };
				}
				if (this.mineFor(question)) return { status: 409, body: { error: 'already_answered' } };
				const answer: AnswerItem = {
					id: randomUUID(),
					question_id: question.id,
					author_nickname: this.nickname,
					author_icon: this.icon,
					created_at: new Date().toISOString(),
					body: text,
					is_mine: true,
					is_private: false
				};
				this.mine.push(answer);
				return { status: 201, body: { answer } };
			}
			case 'PATCH /answers/{answer_id}': {
				if (!this.loggedIn) return this.unauthorized();
				const id = call.path.split('/').at(-1) ?? '';
				const a = this.mine.find((x) => x.id === id);
				if (!a) return { status: 404, body: { error: 'not_found' } };
				const b = call.body;
				if (b === null || typeof b !== 'object' || Array.isArray(b)) {
					return { status: 400, body: { error: 'invalid_body' } };
				}
				const o = b as Record<string, unknown>;
				const hasBody = 'body' in o;
				const hasPrivate = 'private' in o;
				if (!hasBody && !hasPrivate) return { status: 400, body: { error: 'invalid_body' } };
				if (hasPrivate && typeof o['private'] !== 'boolean') {
					return { status: 400, body: { error: 'invalid_body' } };
				}
				let text: string | undefined;
				if (hasBody) {
					text = typeof o['body'] === 'string' ? o['body'].trim() : '';
					if (text.length < 1 || [...text].length > 2000) {
						return { status: 400, body: { error: 'invalid_answer_body' } };
					}
				}
				if (text !== undefined) a.body = text;
				if (hasPrivate) a.is_private = o['private'] === true;
				return { status: 200, body: { answer: { ...a } } };
			}
			default:
				return { status: 404, body: { error: 'not_found' } };
		}
	}
}

function inviteCodeOf(path: string): string | null {
	const m = /^\/invites\/([^/]+)/.exec(path);
	if (!m?.[1]) return null;
	try {
		return normalizeInviteCode(decodeURIComponent(m[1]));
	} catch {
		return null;
	}
}

function cors(origin: string | undefined): Record<string, string> {
	return {
		'access-control-allow-origin': origin ?? '*',
		...(origin ? { 'access-control-allow-credentials': 'true' } : {}),
		'access-control-expose-headers': 'Retry-After',
		vary: 'Origin',
		'cache-control': 'no-store'
	};
}

/** 이 페이지의 API 요청을 모두 가짜 API로 보낸다. 페이지를 열기 전에 부른다. */
export async function installApi(page: Page, options: FakeApiOptions = {}): Promise<FakeApi> {
	const api = new FakeApi(options);
	await page.route(`${API_ORIGIN}/**`, async (route: Route) => {
		const req = route.request();
		const headers = cors(req.headers()['origin']);
		if (req.method() === 'OPTIONS') {
			await route.fulfill({
				status: 204,
				headers: {
					...headers,
					'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE',
					'access-control-allow-headers': req.headers()['access-control-request-headers'] ?? '*',
					'access-control-max-age': '600'
				}
			});
			return;
		}
		const url = new URL(req.url());
		let body: unknown = null;
		const raw = req.postData();
		if (raw !== null && raw !== '') {
			try {
				body = JSON.parse(raw);
			} catch {
				body = raw;
			}
		}
		const call: Call = {
			method: req.method(),
			path: url.pathname,
			url: req.url(),
			body,
			headers: req.headers()
		};
		api.calls.push(call);
		const override = api.overrides.get(routeKey(call.method, call.path));
		const reply = (override ? await override(call, api) : undefined) ?? api.defaultReply(call);
		if (reply.hang) {
			await page
				.waitForEvent('requestfailed', {
					predicate: (r) => r === req,
					timeout: 120_000
				})
				.catch(() => undefined);
			return;
		}
		if (reply.delayMs) await new Promise((r) => setTimeout(r, reply.delayMs));
		if (reply.abort) {
			await route.abort('internetdisconnected');
			return;
		}
		await route.fulfill({
			status: reply.status,
			headers: {
				...headers,
				...(reply.body === undefined ? {} : { 'content-type': 'application/json' }),
				...(reply.headers ?? {})
			},
			body: reply.body === undefined ? '' : JSON.stringify(reply.body)
		});
	});
	return api;
}
