// web-client-scene.md 1-3: SceneInput에는 사람마다 { seat, icon?, nickname?, isMe, state }와 색 테마, 단계만 있다.
// 답 본문 칸이 없다. 이 파일은 실제 export를 정적으로 import해 타입을 본다(npm run check가 검사한다).
// 구현 export가 contract.ts의 모양과 맞는지도 여기서 본다. load.ts가 그 모양으로 불러오기 때문이다.
import { describe, expect, expectTypeOf, it } from 'vitest';
import type * as Draw from '#lib/scene/draw/index.js';
import type { SceneInput, ScenePerson } from '#lib/scene/index.js';
import type * as Layout from '#lib/scene/layout/index.js';
import type * as Motion from '#lib/scene/motion/index.js';
import type * as Palette from '#lib/scene/palette.js';
import type * as Watch from '#lib/scene/watch.js';
import type * as C from './contract';
import { loadDraw, loadLayout, loadMotion, loadPalette, loadWatch } from './load';

/** 값이 실제 SceneInput·ScenePerson 타입에 들어가는지 컴파일러가 본다. 실행 때는 객체인지만 돌려준다. */
const acceptsInput = (input: SceneInput): boolean => typeof input === 'object';
const acceptsPerson = (person: ScenePerson): boolean => typeof person === 'object';

describe('SceneInput: 답 본문 칸이 없다', () => {
	it('scene_input_has_only_people_color_theme_and_phase', () => {
		expectTypeOf<keyof SceneInput>().toEqualTypeOf<'people' | 'colorTheme' | 'phase'>();
		expectTypeOf<SceneInput['people']>().toEqualTypeOf<ScenePerson[]>();
		expectTypeOf<SceneInput['colorTheme']>().toEqualTypeOf<'night' | 'fir'>();
		expectTypeOf<SceneInput['phase']>().toEqualTypeOf<'before_reveal' | 'after_reveal'>();
		expect(acceptsInput({ people: [], colorTheme: 'night', phase: 'before_reveal' })).toBe(true);
	});

	it('scene_person_has_only_seat_icon_nickname_is_me_and_state', () => {
		expectTypeOf<keyof ScenePerson>().toEqualTypeOf<
			'seat' | 'icon' | 'nickname' | 'isMe' | 'state'
		>();
		expectTypeOf<ScenePerson['seat']>().toEqualTypeOf<number>();
		expectTypeOf<ScenePerson['isMe']>().toEqualTypeOf<boolean>();
		expectTypeOf<ScenePerson['nickname']>().toEqualTypeOf<string | undefined>();
		expectTypeOf<'waiting'>().toExtend<ScenePerson['state']>();
		expect(acceptsPerson({ seat: 0, isMe: false, state: 'waiting' })).toBe(true);
	});

	it('an_answer_body_cannot_be_put_into_the_scene_input', () => {
		const person = acceptsPerson({
			seat: 1,
			isMe: true,
			state: 'waiting',
			// @ts-expect-error 장면 입력에 답 본문 칸이 없다(web-client-scene.md 1-3)
			body: '올해 가장 좋았던 순간'
		});
		const input = acceptsInput({
			people: [{ seat: 1, isMe: true, state: 'waiting' }],
			colorTheme: 'fir',
			phase: 'after_reveal',
			// @ts-expect-error 장면 입력에 답 목록 칸이 없다
			answers: [{ body: '비밀' }]
		});
		expect([person, input]).toEqual([true, true]);
	});
});

describe('공개 이름: 구현 export가 테스트가 쓰는 모양과 맞다', () => {
	it('layout_exports_match_the_contract', async () => {
		expectTypeOf<typeof Layout.pickScale>().toExtend<C.LayoutApi['pickScale']>();
		expectTypeOf<typeof Layout.sceneGeom>().toExtend<C.LayoutApi['sceneGeom']>();
		expectTypeOf<typeof Layout.toCssBox>().toExtend<C.LayoutApi['toCssBox']>();
		expectTypeOf<typeof Layout.sceneHitBoxes>().toExtend<C.LayoutApi['sceneHitBoxes']>();
		expectTypeOf<typeof Layout.waitingSeatCell>().toExtend<C.LayoutApi['waitingSeatCell']>();
		const m = await loadLayout();
		expect(
			[m.pickScale, m.sceneGeom, m.toCssBox, m.sceneHitBoxes, m.waitingSeatCell].map(
				(f) => typeof f
			)
		).toEqual(Array(5).fill('function'));
	});

	it('draw_motion_watch_and_palette_exports_match_the_contract', async () => {
		expectTypeOf<typeof Draw.drawScene>().toExtend<C.DrawApi['drawScene']>();
		expectTypeOf<typeof Motion.prefersReducedMotion>().toExtend<C.MotionApi['prefersReducedMotion']>();
		expectTypeOf<typeof Watch.watchSceneSize>().toExtend<C.WatchApi['watchSceneSize']>();
		expectTypeOf<typeof Palette.SKY>().toExtend<string>();
		expectTypeOf<typeof Palette.SNOW>().toExtend<string>();
		expectTypeOf<typeof Palette.TREE_COLORS>().toExtend<readonly string[]>();
		expectTypeOf<typeof Palette.THEME_CLASS>().toExtend<C.PaletteApi['THEME_CLASS']>();
		const [d, mo, w, p] = await Promise.all([loadDraw(), loadMotion(), loadWatch(), loadPalette()]);
		expect([d.drawScene, mo.prefersReducedMotion, w.watchSceneSize].map((f) => typeof f)).toEqual(
			Array(3).fill('function')
		);
		expect(typeof p.SKY).toBe('string');
	});

	it('inputs_the_tests_build_are_valid_scene_inputs', () => {
		expectTypeOf<C.SceneInput>().toExtend<SceneInput>();
		const t: C.SceneInput = {
			people: [{ seat: 3, isMe: false, state: 'waiting' }],
			colorTheme: 'night',
			phase: 'before_reveal'
		};
		expect(acceptsInput(t)).toBe(true);
	});
});
