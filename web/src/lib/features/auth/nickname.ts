// 겹친 닉네임의 제안(flows 4-B "꾸밈말 + 이름", flow-01-entry.md 5-2·"꾸밈말", 시안 suggest). LLM을 쓰지 않는다.
// 꾸밈말 목록은 messages.ts(12-06 8차 155개). 고르기는 목록에서 무작위(12-06 10차).
// 겹침 비교(띄어쓰기 무시)는 #76 2b 계약 뒤에 서버와 같이 바꾼다. 여기서는 비교하지 않는다.
import { messages } from './messages';

export const NICKNAME_MAX = 20;
/** 이보다 긴 닉네임은 제안에서 닉네임 대신 낱말(NOUNS)을 쓴다(시안 suggest) */
const SUGGEST_BASE_MAX = 15;
const SUGGEST_COUNT = 3;

/** 닉네임 칸 값: 코드 포인트 20자까지 */
export function clampNickname(raw: string): string {
	const chars = [...raw];
	return chars.length > NICKNAME_MAX ? chars.slice(0, NICKNAME_MAX).join('') : raw;
}

/**
 * 겹친 닉네임에 꾸밈말을 붙인 제안(최대 3개): "꾸밈말 + 띄어쓰기 + 닉네임(띄어쓰기를 뺀 값)".
 * 닉네임이 15자를 넘으면 닉네임 대신 낱말 하나. 꾸밈말이 그 이름과 같으면 건너뛴다. 20자를 넘는 것은 내지 않는다.
 * @param random 0 이상 1 미만(테스트가 씨앗 있는 난수를 넣는다). 고르기는 이 난수에만 기댄다.
 */
export function nicknameSuggestions(taken: string, random: () => number = Math.random): string[] {
	const pickIndex = (n: number) => Math.min(n - 1, Math.floor(random() * n));
	let base = taken.replace(/\s+/g, '');
	if ([...base].length > SUGGEST_BASE_MAX) {
		const nouns = messages.nicknameNouns;
		base = nouns[pickIndex(nouns.length)] ?? nouns[0];
	}
	const pool: string[] = [...messages.nicknameModifiers];
	const out: string[] = [];
	while (out.length < SUGGEST_COUNT && pool.length > 0) {
		const [mod] = pool.splice(pickIndex(pool.length), 1);
		if (mod === undefined || mod === base) continue;
		const s = `${mod} ${base}`;
		if ([...s].length <= NICKNAME_MAX && !out.includes(s)) out.push(s);
	}
	return out;
}
