// 장면 엔진(web-client-scene.md). routes는 이 파일이 내보낸 것만 쓴다(web-client.md 2-2).
export { default as Scene } from './Scene.svelte';
export type {
	SceneInput,
	ScenePerson,
	SceneColorTheme,
	ScenePhase,
	PersonState,
	SceneGeom,
	ScreenSize
} from './types';
export { THEME_CLASS } from './palette';
export { default as PersonPicture } from './PersonPicture.svelte';
export { describePerson, isPersonIcon, type PersonIcon } from './sprites/person/index';
