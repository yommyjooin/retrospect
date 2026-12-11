// 공개 후 얼굴 장식의 자리 차례와 무작위 얼굴(흐름 03 ①, #201). 그리기는 RevealedYard.svelte, 자리 좌표는 scene/layout ornaments.ts.
import { ICON_COUNTS, ICON_KEYS, type PersonIconValue } from '#lib/scene/index.js';

/** 닉네임 씨앗(FNV-1a 32비트). 같은 닉네임은 늘 같은 값 */
export function nicknameSeed(nickname: string): number {
	let h = 0x811c9dc5;
	for (const ch of nickname) {
		h ^= ch.codePointAt(0) ?? 0;
		h = Math.imul(h, 0x01000193) >>> 0;
	}
	return h;
}

/**
 * 장식 자리 차례: 닉네임 씨앗 순서. 서버 명단 순서(정해지지 않음)와 상관없이 같은 명단이면 같은 사람이 같은 자리에 앉고,
 * 가나다순으로 위에서 아래로 줄 세우지 않는다(시안 "씨앗으로 섞음"). 돌려준 차례 k가 scene ornamentCell(k)의 자리다.
 */
export function seatOrder<T extends { readonly nickname: string }>(list: readonly T[]): T[] {
	return [...list].sort(
		(a, b) => nicknameSeed(a.nickname) - nicknameSeed(b.nickname) || (a.nickname < b.nickname ? -1 : 1)
	);
}

/**
 * 함께하지 않은 사람에게 보이는 무작위 얼굴 장식 수(flows 0-6·7, Q7-15: frontend-dev가 고른다).
 * 시즌의 사람 수(people_count, 숫자는 보이지 않는다)를 15명 이하 모양의 자리 수(15)까지. 16명 이상 모양은 ④에서.
 */
export function anonymousOrnamentCount(peopleCount: number, seats: number): number {
	return Math.max(0, Math.min(seats, Math.floor(peopleCount)));
}

/** 무작위 얼굴 하나(실제 아이콘과 상관없음, 들어올 때마다 다름, flows 0-12). 보안과 상관없어 Math.random */
export function randomFace(random: () => number = Math.random): PersonIconValue {
	const out = {} as Record<(typeof ICON_KEYS)[number], number>;
	for (const k of ICON_KEYS) out[k] = Math.min(ICON_COUNTS[k] - 1, Math.floor(random() * ICON_COUNTS[k]));
	return out;
}

/** 31명 이상 눈길에 서는 사람을 섞는 씨앗: 세션(페이지를 연 동안) 하나. 연출 끝과 마당이 같은 사람을 세운다(#282) */
const STAND_SEED = Math.floor(Math.random() * 2 ** 31);

/** 눈길 여덟: 나(공개 전 참여) 먼저 + 나머지를 세션 씨앗으로 섞은 순서의 앞에서부터 */
export function standPick<T extends { readonly nickname: string; readonly isMe: boolean }>(
	list: readonly T[],
	count: number
): T[] {
	const key = (nickname: string) => {
		let h = 2166136261 ^ STAND_SEED;
		for (const ch of nickname) h = Math.imul(h ^ (ch.codePointAt(0) ?? 0), 16777619) >>> 0;
		return h;
	};
	const rest = list.filter((p) => !p.isMe).sort((a, b) => key(a.nickname) - key(b.nickname));
	return [...list.filter((p) => p.isMe), ...rest].slice(0, count);
}
