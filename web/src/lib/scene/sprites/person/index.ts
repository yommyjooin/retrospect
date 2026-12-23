// 사람 아이콘 모듈(web-client-scene.md 3-2). 장면 밖(닉네임 짓기·목록)은 PersonIcon.svelte로 그린다.
export {
	ACCESSORY,
	CLOTH,
	DEFAULT_ICON,
	HAIR,
	HAIR_STYLE,
	HEADWEAR,
	ICON_COUNTS,
	ICON_KEYS,
	SKIN,
	isPersonIcon,
	toPersonIcon
} from './parts';
export type { PersonIcon, PersonIconKey } from './parts';
export { PERSON_SIZES, personSpan, personSprite, renderPerson } from './render';
export type { PersonOptions, PersonSize } from './render';
export { describePerson } from './describe';
export { FIG_BACK, randomBackColors, renderBack, type BackColors } from './back';
