// 뒷모습(web-client-scene.md 3-3 "뒷모습", flow-01-entry.md "가린 사람"): 로그인 전·남기기 전 눈길 위 사람.
// 얼굴·닉네임 없이 트리를 바라본 뒷모습(FIG_BACK 7×11칸). 모자·띠·머리·목도리·옷 색은 자리마다 무작위이고
// 그 사람의 실제 아이콘과 상관없다. 서버에 보내지 않는다. 머리 실루엣 칸은 더하지 않는다(person-icon-parts.md 4절).
import { CLOTH, HAIR, PERSON_CREAM, PERSON_LEG } from './parts';

/** 7×11칸 */
export const FIG_BACK: readonly string[] = [
	'...W...',
	'..HHH..',
	'.HHHHH.',
	'.hjhjh.',
	'.AAAAA.',
	'.AAAAA.',
	'.AAAAA.',
	'FFFFFF.',
	'.OFOOO.',
	'.OOOOO.',
	'.E...E.'
];

/** 뒷모습 한 사람의 색 */
export type BackColors = {
	readonly hat: string;
	readonly band: string;
	readonly hair: string;
	readonly scarf: string;
	readonly outfit: string;
};

/** 시안 anonPal: 모자·목도리·옷은 천 색, 머리는 머리색, 띠는 반반 흰색·천 색. random은 0 이상 1 미만 */
export function randomBackColors(random: () => number): BackColors {
	const pick = (list: readonly (readonly [string, string])[]) =>
		list[Math.min(list.length - 1, Math.floor(random() * list.length))]?.[0] ?? '';
	const hat = pick(CLOTH);
	const band = random() < 0.5 ? PERSON_CREAM : pick(CLOTH);
	return { hat, band, hair: pick(HAIR), scarf: pick(CLOTH), outfit: pick(CLOTH) };
}

/** 뒷모습 그림 지도와 색 */
export function renderBack(colors: BackColors): { map: readonly string[]; colors: Record<string, string> } {
	return {
		map: FIG_BACK,
		colors: {
			W: PERSON_CREAM,
			H: colors.hat,
			j: colors.hat,
			h: colors.band,
			A: colors.hair,
			F: colors.scarf,
			O: colors.outfit,
			E: PERSON_LEG
		}
	};
}
