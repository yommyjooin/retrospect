// 16명 이상 공개 후 마당 모양과 자리(#282, docs/design/reveal-spec.md 6절). DOM 없이 돈다.
// n은 함께한 사람(summary.participants)의 수다(함께하지 않은 사람은 화면이 정한 자리 수).
//   1–15 big: 트리 안 15자리(ornaments.ts). 16–30 mid: 트리 안 육각 배열, 장식 32px. 31 이상 stand: 트리엔 불빛만, 눈길에 여덟 + 팻말.
import { seeded } from '../sprites/grid';
import { treeHalfWidth } from '../sprites/yard';
import { ORNAMENT_SEATS } from './ornaments';
import { waitingSeatOrder } from './seats';

export type CrowdMode = 'big' | 'mid' | 'stand';

/** 눈길(stand)에 서는 사람 수. 팻말 글은 "함께한 {N}명"(N = 시즌 함께한 사람 전체 수) */
export const STAND_PEOPLE = 8;
/** 팻말이 서는 앞줄 가운데 둘 사이의 두 자리(팻말은 3·4 가운데). stand 눈길 사람은 이 둘을 쓰지 않는다 */
const SIGN_SEATS: readonly number[] = [3, 4];

/**
 * stand 눈길에 서는 차례(#714). 공개 전 마당과 같은 차례 `waitingSeatOrder(W)`에서 팻말 자리(3·4)를 뺀 여덟.
 * 첫 자리가 "나"의 자리이고 팻말 바로 옆 앞줄이다. 연출 끝 장면과 공개 후 마당이 같은 차례를 쓴다.
 */
export function standSeatOrder(width: number): readonly number[] {
	return waitingSeatOrder(width).filter((seat) => !SIGN_SEATS.includes(seat));
}

/** mid 장식 지름과 그 안 그림 지름(CSS px) */
export const MID_BALL = 32;
export const MID_ART = 28;
/** 장식 간격을 36 → 34 → 32px 순으로 시험한다(들어가는 가장 넓은 것) */
const GAPS = [36, 34, 32] as const;
const MID_SEED = 9;

/** 트리 육각 배열 자리(칸). 같은 입력은 같은 자리다(씨앗 9). 32px 간격에도 모자라면 null */
export function midSeats(n: number, S: number): [number, number][] | null {
	for (const gap of GAPS) {
		const sp = gap / S;
		const out: [number, number][] = [];
		let row = 0;
		for (let v = 27; v <= 73; v += sp * 0.866, row++) {
			const h = treeHalfWidth(Math.round(v));
			if (h < 0) continue;
			const off = (row % 2) * (sp / 2);
			for (let u = 65 - h + sp / 2 - 0.5 + off; u <= 65 + h - sp / 2 + 0.5; u += sp) out.push([u, v]);
		}
		if (out.length >= n) {
			const r = seeded(MID_SEED);
			for (let i = out.length - 1; i > 0; i--) {
				const j = Math.floor(r() * (i + 1));
				const t = out[i]!;
				out[i] = out[j]!;
				out[j] = t;
			}
			return out.slice(0, n);
		}
	}
	return null;
}

/** 장면 배율 S에서 n명을 그리는 모양 */
export function crowdMode(n: number, S: number): CrowdMode {
	if (n <= ORNAMENT_SEATS) return 'big';
	if (n <= 30 && midSeats(n, S) !== null) return 'mid';
	return 'stand';
}
