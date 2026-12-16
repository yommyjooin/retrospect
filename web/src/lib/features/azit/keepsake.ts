// 기념품 이름과 "기념품이 빠지는 지우기" 판정(flows 11 "12/25 아지트 탭 화면", "기념품이 빠지는 지우기", 계약 azits.md `MyKeepsake`).
// 둘 다 순수 함수다. 확인 창에 붙이는 일은 다이어리·마당 내 답 쪽이 한다.

/** 기념품 한 칸의 값(오브제 × 해). 남의 아지트 `Keepsake`·내 아지트 `MyKeepsake`가 둘 다 갖는다 */
export type KeepsakeKey = { readonly object_type: string; readonly year: number };

/** 판정에 쓰는 내 기념품의 키(`MyKeepsake`) */
export type MyKeepsakeInput = KeepsakeKey & {
	readonly state: 'received' | 'upcoming';
	readonly sole_answer_id: string | null;
};

/** 오브제 이름. 앱이 모르는 오브제는 그냥 "기념품"으로 부른다 */
const OBJECT_NAMES: Record<string, string> = { tree: '크리스마스 트리' };

/** 기념품 이름: "2026 크리스마스 트리"(해 + 오브제). 시즌 이름은 없다 */
export function keepsakeName(k: KeepsakeKey): string {
	return `${k.year} ${OBJECT_NAMES[k.object_type] ?? '기념품'}`;
}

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
