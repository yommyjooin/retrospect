// 사람 아이콘 부위 목록과 색(web-client-scene.md 3-1, design/current/person-icon-parts.md 1·5절).
// 번호 = 배열 자리. 목록에는 뒤에만 더한다. 있던 번호의 뜻·색을 바꾸거나 지우지 않는다(12-06 대표).
// 계약 answers.md "사람 아이콘" 표와 같아야 한다(parts.test.ts가 개수를 본다).

/** 계약의 Icon과 같은 모양(scene은 api를 모른다, web-client.md 2-2). 값은 서버가 준 것만 그린다 */
export type PersonIcon = {
	readonly skin: number;
	readonly hair_style: number;
	readonly hair_color: number;
	readonly headwear: number;
	readonly headwear_color: number;
	readonly accessory: number;
	readonly accessory_color: number;
	readonly outfit_color: number;
	readonly scarf_color: number;
};

export type PersonIconKey = keyof PersonIcon;

/** `skin` [피부, 볼] (밝은 → 짙은) */
export const SKIN: readonly (readonly [string, string])[] = [
	['#F7DCC4', '#F2A7A0'],
	['#EFC29C', '#E8968A'],
	['#D29A6C', '#C46F5C'],
	['#A86A40', '#C0604A'],
	['#6F4327', '#A04A3C']
];

/** `hair` [색, 이름] (12-06 2판 값) */
export const HAIR: readonly (readonly [string, string])[] = [
	['#231915', '검은'],
	['#5A2A2A', '갈색'],
	['#C47A2C', '밤빛'],
	['#E3C46A', '금빛'],
	['#9A9AA6', '회색'],
	['#A8302A', '빨간'],
	['#3B4BA8', '파란'],
	['#EE7A96', '분홍']
];

/** `cloth` [색, 이름]: 모자·장신구·옷·목도리가 같이 쓴다 */
export const CLOTH: readonly (readonly [string, string])[] = [
	['#D7263D', '빨간'],
	['#2F6FB5', '파란'],
	['#2E7D4A', '초록'],
	['#F5C842', '노란'],
	['#8E5BB5', '보라'],
	['#FF8A1F', '주황'],
	['#F7B6C8', '분홍'],
	['#F2E3C6', '크림색']
];

export const HAIR_STYLE: readonly string[] = ['짧은', '긴', '단발', '양갈래'];
/** 0 = 없음 */
export const HEADWEAR: readonly string[] = ['없음', '털모자', '귀마개', '베레모', '리본'];
/** 0 = 없음 */
export const ACCESSORY: readonly string[] = ['없음', '안경'];

/** 키별 개수(계약 "사람 아이콘" 표) */
export const ICON_COUNTS: Readonly<Record<PersonIconKey, number>> = {
	skin: SKIN.length,
	hair_style: HAIR_STYLE.length,
	hair_color: HAIR.length,
	headwear: HEADWEAR.length,
	headwear_color: CLOTH.length,
	accessory: ACCESSORY.length,
	accessory_color: CLOTH.length,
	outfit_color: CLOTH.length,
	scarf_color: CLOTH.length
};

export const ICON_KEYS = Object.keys(ICON_COUNTS) as PersonIconKey[];

/** 기본 아이콘(모든 값 0). 범위 밖 값이나 빠진 키를 받으면 이것을 그린다(3-1 판 규칙 2) */
export const DEFAULT_ICON: PersonIcon = {
	skin: 0,
	hair_style: 0,
	hair_color: 0,
	headwear: 0,
	headwear_color: 0,
	accessory: 0,
	accessory_color: 0,
	outfit_color: 0,
	scarf_color: 0
};

/** 9개 키가 모두 있고 0 ≤ 값 < 개수인 정수인가. 더 있는 키는 보지 않는다(뒤에 더한 부위를 옛 화면이 받을 때) */
export function isPersonIcon(raw: unknown): raw is PersonIcon {
	if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return false;
	const o = raw as Record<string, unknown>;
	return ICON_KEYS.every((k) => {
		const v = o[k];
		return typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < ICON_COUNTS[k];
	});
}

/** 그릴 값: 맞으면 9개 키만 골라 그대로, 아니면 기본 아이콘. 던지지 않는다 */
export function toPersonIcon(raw: unknown): PersonIcon {
	if (!isPersonIcon(raw)) return DEFAULT_ICON;
	const out = {} as Record<PersonIconKey, number>;
	for (const k of ICON_KEYS) out[k] = raw[k];
	return out;
}

/** 사람 그림 고정 색(person-icon-parts.html lookPal) */
export const PERSON_INK = '#141414';
export const PERSON_EYE = '#1B1530';
export const PERSON_CREAM = '#FFFDF6';
export const PERSON_GLASS = '#DDEFFF';
export const PERSON_LEG = '#2A2F3A';
