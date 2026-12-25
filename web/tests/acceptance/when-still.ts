// 움직임이 끝난 자리를 잰다. "두 프레임 자리가 같다"로 멈춤을 짐작하지 않는다: 바쁠 때는 올라오는 중에도(또는 움직이기 전에도)
// 두 프레임이 거의 같을 수 있다(main CI 12-26, 시트가 150/220ms일 때 두 프레임 차이 0.11px).
// 끝의 신호는 브라우저의 것(Web Animations의 getAnimations·finished)을 쓰고, 끝난 그 순간 같은 evaluate 안에서 잰다.
import type { Locator } from '@playwright/test';

/**
 * el과 그 조상·자손의 끝이 있는 움직임(CSS animation·transition)이 모두 끝나 효과가 걷힐 때까지 기다린다. 끝이 없는 움직임은 세지 않는다.
 * finished 뒤에도 한 프레임쯤 끝 값이 아닌 자리가 남을 수 있어(WebKit), 끝난 움직임이 목록에서 빠질 때까지 본다(fill로 남는 것은 빼고).
 * 움직임이 끝나지 않으면 시험의 시간 제한에서 실패한다.
 */
const untilStill = async (el: Element): Promise<void> => {
	for (;;) {
		const left = document.getAnimations().filter((a) => {
			const t = (a.effect as KeyframeEffect | null)?.target;
			if (!t || !(el.contains(t) || t.contains(el))) return false;
			const timing = a.effect?.getComputedTiming();
			if (timing?.endTime === Infinity) return false;
			return !(a.playState === 'finished' && (timing?.fill === 'forwards' || timing?.fill === 'both'));
		});
		if (left.length === 0) return;
		await Promise.all(left.map((a) => a.finished.catch(() => undefined)));
		await new Promise<void>((r) => requestAnimationFrame(() => r()));
	}
};

/**
 * 움직임이 끝난 순간 measure(el, arg)를 부른다. 기다림과 재기가 evaluate 한 번이라 사이에 화면이 바뀌지 않는다.
 * measure는 페이지 안에서 돈다: 바깥 변수를 쓰지 않고, 값은 arg로 받는다. 동기 함수여야 한다.
 */
export async function whenStill<R, A = undefined>(scope: Locator, measure: (el: Element, arg: A) => R, arg?: A): Promise<R> {
	// 두 함수를 한 함수로 묶는다. Playwright는 함수의 글을 페이지로 보내므로 바깥 함수를 부르는 꼴로는 쓸 수 없다
	// eslint-disable-next-line @typescript-eslint/no-implied-eval -- 시험 코드 안의 두 함수만 묶는다
	const both = new Function(
		'el',
		'arg',
		`return (${String(untilStill)})(el).then(() => (${String(measure)})(el, arg));`
	) as (el: Element, arg: unknown) => Promise<R>;
	return scope.evaluate(both, arg);
}
