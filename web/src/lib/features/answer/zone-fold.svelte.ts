// 구역 머리글의 접힘(#737, flows 02 "접기와 펴기"·07 7-4). 마당 화면 하나가 열려 있는 동안만 산다:
// 시트를 닫았다 열어도, [함께한 사람]에 다녀와도 그대로이고 기기에는 적지 않는다. 마당을 나가거나 새로 읽으면 마당 쪽이 새로 만든다.
// 구역마다 접힘 여부만 안다(답 수는 모른다). 열쇠: 'past' | 'present' | 'future' | 'reveal'.
import { SvelteSet } from 'svelte/reactivity';

export class ZoneFold {
	#folded = new SvelteSet<string>();

	isFolded(key: string): boolean {
		return this.#folded.has(key);
	}

	toggle(key: string): void {
		if (this.#folded.has(key)) this.#folded.delete(key);
		else this.#folded.add(key);
	}

	/** 다른 화면이 그 구역의 줄을 보여야 할 때(남기고 돌아옴) 먼저 편다 */
	expand(key: string): void {
		this.#folded.delete(key);
	}
}
