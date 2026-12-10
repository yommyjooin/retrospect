// 넘겨보기 차례(흐름 03 ②, #201, flows 7 "넘겨보기"·6 "끝 → 한 통씩 넘겨 읽기"). 화면 없는 순수 규칙이다.
// 질문 구역은 계약에 없다(#194 남은 일). 구역 계약 전에는 공개 전 질문 모두를 한 구역(position 순), 공개일 질문을 다른 구역으로 본다.
import type { SeasonParticipant, SeasonQuestion } from '#lib/features/season/index.js';
import { peopleOrder, readingOrder, type ReadAnswer } from './read';

/** 질문 차례: 공개 전 질문(position) → 공개일 질문 */
export function questionRank(questions: readonly SeasonQuestion[]): Map<string, number> {
	return new Map(
		[...questions]
			.sort((a, b) => Number(a.phase === 'after_reveal') - Number(b.phase === 'after_reveal') || a.position - b.position)
			.map((q, i): [string, number] => [q.id, i])
	);
}

/** 질문별: 그 질문이 든 구역의 답 전부. 질문마다 내 답 → 가나다순, 질문은 position 순. 답 없는 질문은 건너뛴다 */
export function questionDeck(
	answers: readonly ReadAnswer[],
	questions: readonly SeasonQuestion[],
	questionId: string
): ReadAnswer[] {
	const phase = questions.find((q) => q.id === questionId)?.phase;
	if (phase === undefined) return [];
	const rank = questionRank(questions);
	const ids = questions
		.filter((q) => q.phase === phase)
		.sort((a, b) => (rank.get(a.id) ?? 0) - (rank.get(b.id) ?? 0))
		.map((q) => q.id);
	return ids.flatMap((id) => readingOrder(answers.filter((a) => a.questionId === id)));
}

/** 사람별: 그 사람의 읽을 수 있는 답을 질문 순서로 */
export function personDeck(
	answers: readonly ReadAnswer[],
	questions: readonly SeasonQuestion[],
	nickname: string
): ReadAnswer[] {
	const rank = questionRank(questions);
	return answers
		.filter((a) => a.authorNickname === nickname)
		.sort((a, b) => (rank.get(a.questionId) ?? 0) - (rank.get(b.questionId) ?? 0));
}

/** 사람별 끝 장의 "다음 사람": 함께한 사람 목록 순서에서 뒤로, 읽을 답이 있는 첫 사람. 없으면 null */
export function nextPerson(
	people: readonly SeasonParticipant[],
	answers: readonly ReadAnswer[],
	current: string
): string | null {
	const order = peopleOrder(people);
	const at = order.findIndex((p) => p.nickname === current);
	if (at < 0) return null;
	return order.slice(at + 1).find((p) => answers.some((a) => a.authorNickname === p.nickname))?.nickname ?? null;
}

function shuffled<T>(list: readonly T[], rand: () => number): T[] {
	const out = [...list];
	for (let i = out.length - 1; i > 0; i -= 1) {
		const j = Math.floor(rand() * (i + 1));
		[out[i], out[j]] = [out[j] as T, out[i] as T];
	}
	return out;
}

/** n개 남았고 마지막이 last일 때, 같은 사람이 연달아 나오지 않게 늘어놓을 수 있나 */
function arrangeable(counts: ReadonlyMap<string, number>, n: number, last: string | null): boolean {
	if (n === 0) return true;
	const half = Math.ceil(n / 2);
	for (const [who, c] of counts) {
		if (c > half) return false;
		// 마지막 사람은 다음 자리에 올 수 없다: 홀수 개를 다 채우려면 첫 자리가 필요하다
		if (who === last && n % 2 === 1 && c === half) return false;
	}
	return true;
}

/**
 * 한 통씩 넘겨 읽기(섞인 순서, flows 6): 내 나만 보는 답은 뺀다(Q7-20). 첫 장은 내 답(질문 순서로 첫 답, 없으면 섞인 순서 첫 장).
 * 그 뒤는 무작위. 같은 사람이 연달아 나오지 않는다(늘어놓을 수 있을 때).
 */
export function mixedDeck(
	answers: readonly ReadAnswer[],
	questions: readonly SeasonQuestion[],
	rand: () => number = Math.random
): ReadAnswer[] {
	const left = shuffled(
		answers.filter((a) => !(a.isMine && a.isPrivate)),
		rand
	);
	const counts = new Map<string, number>();
	for (const a of left) counts.set(a.authorNickname, (counts.get(a.authorNickname) ?? 0) + 1);
	const bump = (who: string, by: number) => counts.set(who, (counts.get(who) ?? 0) + by);
	const out: ReadAnswer[] = [];
	const take = (i: number) => {
		const [a] = left.splice(i, 1);
		if (!a) return;
		bump(a.authorNickname, -1);
		out.push(a);
	};
	const rank = questionRank(questions);
	let first = -1;
	left.forEach((a, i) => {
		if (!a.isMine) return;
		const best = left[first];
		if (!best || (rank.get(a.questionId) ?? 0) < (rank.get(best.questionId) ?? 0)) first = i;
	});
	if (first >= 0) take(first);
	while (left.length > 0) {
		const prev = out.at(-1)?.authorNickname ?? null;
		let at = left.findIndex((a) => {
			if (a.authorNickname === prev) return false;
			bump(a.authorNickname, -1);
			const ok = arrangeable(counts, left.length - 1, a.authorNickname);
			bump(a.authorNickname, 1);
			return ok;
		});
		if (at < 0) {
			// 늘어놓을 수 없는 시즌: 직전과 다른 사람 중 남은 답이 가장 많은 사람부터
			let most = -1;
			left.forEach((a, i) => {
				if (a.authorNickname === prev) return;
				const best = left[most];
				if (!best || (counts.get(a.authorNickname) ?? 0) > (counts.get(best.authorNickname) ?? 0)) most = i;
			});
			at = most < 0 ? 0 : most;
		}
		take(at);
	}
	return out;
}
