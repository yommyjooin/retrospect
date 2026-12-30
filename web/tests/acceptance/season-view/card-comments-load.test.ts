// 한마디 부품(CardComments)의 불러오기: 실패한 뒤에도 다시 부를 수 있다(#590 QA 권고, 12-19 델타 241f70f).
// 명세: docs/design/flows/07-after-reveal.md "한마디 요청 결과" GET 줄(서버 오류·끊김·시간 초과 → 한 줄 + "다시 시도하기",
// 누르면 GET을 다시 부른다), 11-azit-diary.md "시즌 안 화면 공통" "부르는 때" 3(다시 부르는 길은 미리보기 실패 줄과 한 장의 "다시 시도하기"),
// "미리보기 실패 줄"("다시 부른 결과": 실패 → 그대로 실패, 다시 누를 수 있다), "답마다 한마디 상태"(불러오기 실패: 다시 해 볼 수 있다).
// e2e(failure.e2e.ts)는 가짜 서버 응답으로 다시 시도를 본다. 이 파일은 요청 함수가 응답 대신 예외를 던진 경우까지 부품 하나로 본다.
// 부품의 공개 모양(생성자 (답 id, 내 답인가, 알림, 연 계정(#755)), load(), status, items)과 요청 함수 loadComments는 src/lib/features/answer/comments.test.ts와 같은 이음매다.
// 작성: test-designer(#590). 구현이 이 파일을 고치지 않는다.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AccountBinding, type CommentItemWire } from '#lib/api/index.js';

const m = vi.hoisted(() => ({
	epoch: 1,
	markLoggedOut: vi.fn(),
	goto: vi.fn(),
	loadComments: vi.fn(),
	postComment: vi.fn(),
	deleteComment: vi.fn(),
	setCommentHidden: vi.fn()
}));

vi.mock('#lib/features/auth/index.js', async (orig) => ({
	// 이름을 하나씩 적지 않는다: 부품이 auth의 새 이름을 써도 여기는 깨지지 않는다
	...(await orig<object>()),
	markLoggedOut: () => {
		m.markLoggedOut();
	},
	sessionEpoch: () => m.epoch
}));
vi.mock('$app/navigation', () => ({ goto: m.goto }));
vi.mock('$app/paths', () => ({ resolve: (p: string) => p }));
vi.mock('#lib/features/answer/comments.js', async (orig) => ({
	...(await orig<typeof import('#lib/features/answer/comments.js')>()),
	loadComments: m.loadComments,
	postComment: m.postComment,
	deleteComment: m.deleteComment,
	setCommentHidden: m.setCommentHidden
}));

import { CardComments } from '#lib/features/answer/comments.svelte.js';

const item = (id: string): CommentItemWire =>
	({
		id,
		answer_id: 'a1',
		body: `한마디 ${id}`,
		author_nickname: '하늘',
		author_icon: null,
		is_mine: false,
		is_hidden: null,
		created_at: '2026-12-26T00:00:00Z'
	}) as unknown as CommentItemWire;

const ok = (ids: string[]) => ({ ok: true as const, status: 200, data: { items: ids.map(item) } });
const fail = (status: number, error = 'x') => ({ ok: false as const, status, error });

/** 첫 부르기가 실패하는 경우들: 응답 5xx, 끊김(0), 공개 전 409, 그리고 요청 함수가 예외를 던짐 */
const FIRST_FAILURES: readonly [string, () => void][] = [
	['status_500', () => m.loadComments.mockResolvedValueOnce(fail(500))],
	['status_503', () => m.loadComments.mockResolvedValueOnce(fail(503, 'service_unavailable'))],
	['network_0', () => m.loadComments.mockResolvedValueOnce(fail(0, 'network'))],
	['status_409_not_revealed', () => m.loadComments.mockResolvedValueOnce(fail(409, 'not_revealed'))],
	['thrown', () => m.loadComments.mockRejectedValueOnce(new TypeError('Failed to fetch'))]
];

const make = () => new CardComments('a1', false, vi.fn(), new AccountBinding('u-1'));

/** 실패한 부르기는 거절될 수도 있다(예외). 어느 쪽이든 다음 부르기를 막지 않아야 한다 */
const loadIgnoringErrors = (c: CardComments) => c.load().catch(() => undefined);

describe('CardComments.load after a failure', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		m.loadComments.mockReset();
	});

	it.each(FIRST_FAILURES)('a_load_can_be_called_again_after_%s_and_the_second_answer_is_used', async (_id, run) => {
		const c = make();
		run();
		await loadIgnoringErrors(c);
		expect(m.loadComments).toHaveBeenCalledTimes(1);
		expect(c.items).toEqual([]);
		m.loadComments.mockResolvedValueOnce(ok(['c2', 'c1']));
		await c.load();
		expect(m.loadComments, '다시 부르면 요청이 다시 나간다').toHaveBeenCalledTimes(2);
		expect(c.status).toBe('ready');
		expect(c.items.map((x) => x.id)).toEqual(['c2', 'c1']);
	});

	it.each(FIRST_FAILURES.filter(([id]) => id !== 'thrown'))('a_failed_load_of_%s_is_the_retryable_failure_state', async (_id, run) => {
		const c = make();
		run();
		await c.load();
		expect(c.status).toBe('failed');
	});

	it('failing_twice_in_a_row_stays_failed_and_a_third_call_still_goes_out', async () => {
		const c = make();
		m.loadComments.mockResolvedValueOnce(fail(503)).mockRejectedValueOnce(new TypeError('Failed to fetch'));
		await loadIgnoringErrors(c);
		await loadIgnoringErrors(c);
		expect(m.loadComments).toHaveBeenCalledTimes(2);
		expect(c.status).not.toBe('ready');
		m.loadComments.mockResolvedValueOnce(ok(['c1']));
		await c.load();
		expect(m.loadComments).toHaveBeenCalledTimes(3);
		expect(c.status).toBe('ready');
	});

	it('a_retry_pressed_twice_while_the_retry_is_in_flight_sends_one_request', async () => {
		// "다시 부르는 동안 … 같은 요청을 둘로 보내지 않는다"(11 "미리보기 실패 줄")는 실패 뒤의 다시 시도에도 그대로다
		const c = make();
		m.loadComments.mockResolvedValueOnce(fail(503));
		await c.load();
		let done!: (v: unknown) => void;
		m.loadComments.mockReturnValueOnce(new Promise((r) => (done = r)));
		const a = c.load();
		const b = c.load();
		expect(m.loadComments).toHaveBeenCalledTimes(2);
		done(ok(['c1']));
		await Promise.all([a, b]);
		expect(c.status).toBe('ready');
	});
});
