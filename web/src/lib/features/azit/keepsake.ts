// 기념품 이름(`keepsake-names.ts`)과 "기념품이 빠지는 지우기" 판정(flows 11 "12/25 아지트 탭 화면", "기념품이 빠지는 지우기", 계약 azits.md `MyKeepsake`).
// 둘 다 순수 함수다. 확인 창에 붙이는 일은 다이어리·마당 내 답 쪽이 한다.

/** 기념품 한 칸의 값(오브제 × 해). 남의 아지트 `Keepsake`·내 아지트 `MyKeepsake`가 둘 다 갖는다 */
export type KeepsakeKey = { readonly object_type: string; readonly year: number };

/** 판정에 쓰는 내 기념품의 키(`MyKeepsake`) */
export type MyKeepsakeInput = KeepsakeKey & {
	readonly state: 'received' | 'upcoming';
	readonly sole_answer_id: string | null;
};

// 기념품 이름은 이름 표 한 곳(`keepsake-names.ts`)이 정한다. 아래는 그 이름을 다시 내보낸다.
export { keepsakeName } from './keepsake-names';

/**
 * 그 답을 지우면 빠지는 받은 기념품. `received`이고 `sole_answer_id`가 그 답 id와 정확히 같은 항목이다.
 * 없으면 null. 입력을 바꾸지 않는다.
 */
export function keepsakeLostByDeleting(
	keepsakes: readonly MyKeepsakeInput[],
	answerId: string
): { object_type: string; year: number } | null {
	const hit = keepsakes.find((k) => k.state === 'received' && k.sole_answer_id !== null && k.sole_answer_id === answerId);
	return hit ? { object_type: hit.object_type, year: hit.year } : null;
}
