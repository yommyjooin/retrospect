// 답 지우기 확인 창의 한 줄 판정(#525, C-525a). 다이어리 SeasonPage와 마당 내 답 읽기가 같은 함수·같은 DeleteWindow를 쓴다.
// - 한마디 판정: 공개 후에만 `GET /answers/{id}/comments`를 부른다(공개 전에는 부르지 않는다). 한마디가 하나라도 있으면(숨긴 한마디·내가 쓴 한마디도) 한 줄이 `deleteLineWithComments`로 바뀐다.
//   404·409는 판정 실패가 아니다("한마디 없음": 보관·지운 질문의 답, 지운 시즌의 답은 계약상 늘 404라 지울 수 없게 되면 안 된다). 실패는 5xx·끊김·20초 시간 초과뿐이다. 401은 로그인(부르는 쪽).
// - 기념품 판정: `keepsakeLine`(azit). 받지 못하면 줄 없이 창 그대로라 지우기를 막지 않는다.
// - 보내기 전(`ready`): 한마디 판정이 끝나야 보낸다. 판정이 실패했으면 보내지 않고 실패 문장, 다시 누르면 판정부터 다시 한다.
//   다시 판정한 결과로 한 줄이 바뀌면(한마디 있음) 보내지 않고 바뀐 줄을 보여 한 번 더 누르게 한다. 같으면 보낸다.
// answer·azit는 늦게 받는다: 이 기능의 index.ts는 아래 탭 화면도 import하므로 정적으로 import하면 그 묶음에 글쓰기·아지트 코드가 딸려 간다(AnswerMenuLazy와 같은 이유)
import { messages } from './messages';

/** 판정 시간 제한(flows 03 "20초") */
export const JUDGE_TIMEOUT_MS = 20_000;

type CommentVerdict = 'none' | 'some' | 'login' | 'failed';

/** 지우기 "보내도 되나"의 답 */
export type DeleteReady =
	| { kind: 'send' }
	/** 보내지 않고 창에 머문다. failure가 있으면 창의 실패 문장, 없으면 바뀐 줄을 보여 한 번 더 누르게 한다 */
	| { kind: 'stay'; failure: string | null }
	| { kind: 'login' }
	/** 기다리는 사이 창이 닫혔거나 다른 창이 열렸다 */
	| { kind: 'stale' };

async function judgeComments(answerId: string): Promise<CommentVerdict> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	const timeout = new Promise<'timeout'>((resolve) => {
		timer = setTimeout(() => resolve('timeout'), JUDGE_TIMEOUT_MS);
	});
	try {
		const { loadComments } = await import('#lib/features/answer/index.js');
		const res = await Promise.race([loadComments(answerId), timeout]);
		if (res === 'timeout') return 'failed';
		if (res.ok) return res.data.items.length > 0 ? 'some' : 'none';
		if (res.status === 401) return 'login';
		if (res.status === 404 || res.status === 409) return 'none';
		return 'failed';
	} catch {
		return 'failed';
	} finally {
		clearTimeout(timer);
	}
}

export class DeleteJudge {
	/** 확인 창의 한 줄 */
	line = $state<string>(messages.deleteLine);
	/** 기념품 줄(빠지는 지우기일 때만) */
	extra = $state<string | null>(null);

	#run = 0;
	#answerId = '';
	#comments: Promise<CommentVerdict> = Promise.resolve('none');
	#retry = false;

	/** 창을 열 때 한 번: 판정을 시작한다 */
	start(answerId: string, revealed: boolean): void {
		this.#run += 1;
		const mine = this.#run;
		this.#answerId = answerId;
		this.#retry = false;
		this.line = messages.deleteLine;
		this.extra = null;
		const comments: Promise<CommentVerdict> = revealed ? judgeComments(answerId) : Promise.resolve('none');
		this.#comments = comments;
		void comments.then((v) => {
			if (mine === this.#run && v === 'some') this.line = messages.deleteLineWithComments;
		});
		void import('#lib/features/azit/index.js')
			.then((m) => m.keepsakeLine(answerId, 'delete'))
			.catch(() => null)
			.then((l) => {
			// 그사이 창을 닫았거나 다른 창을 열었으면 버린다
			if (mine === this.#run) this.extra = l;
		});
	}

	/** 창을 닫았다 */
	reset(): void {
		this.#run += 1;
		this.#retry = false;
		this.#comments = Promise.resolve('none');
		this.line = messages.deleteLine;
		this.extra = null;
	}

	/** "지우기"를 눌렀다: 한마디 판정이 끝날 때까지 기다린 뒤 보내도 되는지 알려 준다 */
	async ready(): Promise<DeleteReady> {
		const run = this.#run;
		let verdict: CommentVerdict;
		if (this.#retry) {
			// 앞서 판정이 실패했다: 판정부터 다시 한다
			const shown = this.line;
			verdict = await judgeComments(this.#answerId);
			if (run !== this.#run) return { kind: 'stale' };
			if (verdict === 'failed') return { kind: 'stay', failure: messages.deleteFailed };
			this.#retry = false;
			this.#comments = Promise.resolve(verdict);
			if (verdict === 'some') this.line = messages.deleteLineWithComments;
			if (this.line !== shown) return { kind: 'stay', failure: null };
		} else {
			verdict = await this.#comments;
			if (run !== this.#run) return { kind: 'stale' };
		}
		if (verdict === 'login') return { kind: 'login' };
		if (verdict === 'failed') {
			this.#retry = true;
			return { kind: 'stay', failure: messages.deleteFailed };
		}
		return { kind: 'send' };
	}
}
