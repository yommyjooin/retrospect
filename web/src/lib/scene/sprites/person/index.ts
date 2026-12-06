// 사람 아이콘 모듈(web-client-scene.md 3-2).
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
export { PERSON_SIZES, personSprite, renderPerson } from './render';
export type { PersonOptions, PersonSize } from './render';
export { describePerson } from './describe';
