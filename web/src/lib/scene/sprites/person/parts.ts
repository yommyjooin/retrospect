// 사람 아이콘 부위 목록과 색(web-client-scene.md 3-1·3-2, design/current/person-icon-parts.md 1·5절, 계약 answers.md "사람 아이콘").
// 번호 = 배열 자리. 목록에는 뒤에만 더한다. 있던 번호의 뜻·색을 바꾸거나 지우지 않는다(12-06 대표).
// 장면 엔진은 api를 import하지 않으므로 Icon 모양을 여기서 같은 키로 적는다(lib/api IconWire와 구조가 같다).

/** 사람 아이콘 9개 값(계약 `Icon`). 서버가 뽑고 웹은 그대로 그린다 */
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

/** 피부 [피부, 볼] (밝은 → 짙은) */
export const SKIN: readonly (readonly [string, string])[] = [
	['#F7DCC4', '#F2A7A0'],
	['#EFC29C', '#E8968A'],
	['#D29A6C', '#C46F5C'],
	['#A86A40', '#C0604A'],
	['#6F4327', '#A04A3C']
];

/** 머리색 [값, 낭독 이름] (12-06 2판) */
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

/** 천 색(모자·장신구·옷·목도리) [값, 낭독 이름] */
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

/** 키별 개수(계약 표와 같다) */
export const PART_SIZES: Readonly<Record<keyof PersonIcon, number>> = {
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

export const PART_KEYS = Object.keys(PART_SIZES) as (keyof PersonIcon)[];

/** 기본 아이콘(모든 값 0) */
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

/** 9개 키가 모두 범위 안의 정수인가 */
export function isPersonIcon(v: unknown): v is PersonIcon {
	if (v === null || typeof v !== 'object' || Array.isArray(v)) return false;
	const o = v as Record<string, unknown>;
	return PART_KEYS.every((k) => {
		const x = o[k];
		return typeof x === 'number' && Number.isInteger(x) && x >= 0 && x < PART_SIZES[k];
	});
}

/** 그릴 값: 범위 밖 값이나 빠진 키가 있으면 기본 아이콘으로(web-client-scene.md 3-1 판 규칙 2). 오류를 내지 않는다 */
export function iconToDraw(v: unknown): PersonIcon {
	return isPersonIcon(v) ? v : DEFAULT_ICON;
}

/** 사람 그림 테두리(person-icon-parts.md "대비 규칙") */
export const PERSON_OUTLINE = '#141414';
/** 눈 */
export const EYE = '#1B1530';
/** 털모자 방울·띠, 흰 칸 */
export const KNIT_WHITE = '#FFFDF6';
/** 안경 알 */
export const GLASS = '#DDEFFF';
/** 다리 */
export const LEG = '#2A2F3A';
