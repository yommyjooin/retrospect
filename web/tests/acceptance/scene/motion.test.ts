// web-client-scene.md 1-4, web-client-ui.md 5절: 장면 엔진은 matchMedia로 움직임 줄이기 설정을 본다.
import { beforeAll, describe, expect, it } from 'vitest';
import type { MatchMedia, MotionApi } from './contract';
import { loadMotion } from './load';

let motion: MotionApi;
beforeAll(async () => {
	motion = await loadMotion();
});

/** 정해 둔 질의에만 matches를 주는 가짜 matchMedia. 받은 질의를 모은다. */
function fakeMatchMedia(answers: Record<string, boolean>) {
	const asked: string[] = [];
	const mm: MatchMedia = (query) => {
		asked.push(query);
		const key = query.replace(/\s+/g, ' ').trim();
		return {
			matches: answers[key] ?? false,
			media: query,
			addEventListener: () => undefined,
			removeEventListener: () => undefined
		};
	};
	return { mm, asked };
}

describe('prefersReducedMotion', () => {
	it('is_true_when_prefers_reduced_motion_reduce_matches', () => {
		const { mm, asked } = fakeMatchMedia({ '(prefers-reduced-motion: reduce)': true });
		expect(motion.prefersReducedMotion(mm)).toBe(true);
		expect(asked.map((q) => q.replace(/\s+/g, ' ').trim())).toContain(
			'(prefers-reduced-motion: reduce)'
		);
	});

	it('is_false_when_the_user_has_no_preference', () => {
		const { mm } = fakeMatchMedia({ '(prefers-reduced-motion: no-preference)': true });
		expect(motion.prefersReducedMotion(mm)).toBe(false);
	});

	it('does_not_mistake_other_queries_for_reduced_motion', () => {
		const { mm } = fakeMatchMedia({
			'(prefers-reduced-transparency: reduce)': true,
			'(prefers-contrast: more)': true
		});
		expect(motion.prefersReducedMotion(mm)).toBe(false);
	});
});
