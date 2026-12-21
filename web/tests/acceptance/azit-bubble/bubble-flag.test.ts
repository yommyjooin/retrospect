// 아지트 말풍선 판 판정(#592, PM 판단 12-20). 명세: flows 11 "아지트 말풍선" 공통 상태 "판", #592 댓글.
// - 운영 빌드: 상수 AZIT_BUBBLE_ENABLED만 본다. 기기 키는 읽지 않는다.
// - 데모 빌드(VITE_DEMO_ROUTES=1): 기기 키 localStorage['dev:azit-bubble']가 두 방향으로 이긴다. 'off'면 숨김 판, 'on'이면 보통 판.
//   키가 없으면 상수를 따른다.
// 상수는 모듈 안 값이라 테스트가 바꿀 수 없다. 그래서 판정을 순수 함수 bubbleEditionEnabled({ enabled, demoBuild, deviceKey })로 보고
// (상수 true·false 두 값 모두), bubbleEnabled()는 Node에서 저장소가 없거나 막혔을 때·운영 빌드일 때 상수를 따르는지만 본다.
// 데모 빌드에서 키가 실제로 이기는 것은 브라우저 e2e(hidden.e2e.ts 'off', 보통 판 e2e 'on' + mine.e2e.ts 키 확인)가 본다.
import fc from 'fast-check';
import { afterEach, describe, expect, it, vi } from 'vitest';

const FLAG_MODULE = '#lib/features/azit/bubble-flag.js';

interface FlagModule {
	AZIT_BUBBLE_ENABLED: boolean;
	bubbleEnabled: () => boolean;
	bubbleEditionEnabled: (o: { enabled: boolean; demoBuild: boolean; deviceKey: string | null }) => boolean;
}

async function loadFlag(): Promise<FlagModule> {
	vi.resetModules();
	return (await import(FLAG_MODULE)) as FlagModule;
}

/** 키 하나만 든 가짜 저장소 */
function storageWith(key: string | null): Storage {
	const map = new Map<string, string>();
	if (key !== null) map.set('dev:azit-bubble', key);
	return {
		get length() {
			return map.size;
		},
		clear: () => map.clear(),
		getItem: (k: string) => map.get(k) ?? null,
		key: (i: number) => [...map.keys()][i] ?? null,
		removeItem: (k: string) => void map.delete(k),
		setItem: (k: string, v: string) => void map.set(k, v)
	};
}

/** 읽기만 해도 던지는 저장소(막힌 저장소) */
function blockedStorage(): Storage {
	const boom = (): never => {
		throw new DOMException('blocked', 'SecurityError');
	};
	return {
		get length(): number {
			return boom();
		},
		clear: boom,
		getItem: boom,
		key: boom,
		removeItem: boom,
		setItem: boom
	};
}

function stubStorage(s: Storage | undefined): void {
	vi.stubGlobal('localStorage', s);
	vi.stubGlobal('window', s === undefined ? undefined : { localStorage: s });
}

afterEach(() => {
	vi.unstubAllEnvs();
	vi.unstubAllGlobals();
	vi.resetModules();
});

describe('bubble edition decision', () => {
	const TABLE: [string, boolean, boolean, string | null, boolean][] = [
		['demo_no_key_constant_true_is_normal', true, true, null, true],
		['demo_no_key_constant_false_is_hidden', false, true, null, false],
		['demo_key_on_beats_constant_false', false, true, 'on', true],
		['demo_key_on_with_constant_true_is_normal', true, true, 'on', true],
		['demo_key_off_beats_constant_true', true, true, 'off', false],
		['demo_key_off_with_constant_false_is_hidden', false, true, 'off', false],
		['production_ignores_key_on_with_constant_false', false, false, 'on', false],
		['production_ignores_key_off_with_constant_true', true, false, 'off', true],
		['production_no_key_constant_true_is_normal', true, false, null, true],
		['production_no_key_constant_false_is_hidden', false, false, null, false]
	];

	it.each(TABLE)('%s', async (_name, enabled, demoBuild, deviceKey, expected) => {
		const { bubbleEditionEnabled } = await loadFlag();
		expect(bubbleEditionEnabled({ enabled, demoBuild, deviceKey })).toBe(expected);
	});

	// 키는 정확히 'on'·'off'만 이긴다(대소문자·공백·다른 낱말은 키가 없는 것과 같다)
	const ODD_KEYS: [string, string][] = [
		['empty', ''],
		['upper_on', 'ON'],
		['upper_off', 'OFF'],
		['space_on', ' on'],
		['off_space', 'off '],
		['true_word', 'true'],
		['false_word', 'false'],
		['one', '1'],
		['zero', '0']
	];

	it.each(ODD_KEYS)('demo_odd_key_%s_follows_the_constant', async (_id, deviceKey) => {
		const { bubbleEditionEnabled } = await loadFlag();
		expect(bubbleEditionEnabled({ enabled: true, demoBuild: true, deviceKey })).toBe(true);
		expect(bubbleEditionEnabled({ enabled: false, demoBuild: true, deviceKey })).toBe(false);
	});

	it('any_key_other_than_on_or_off_follows_the_constant', async () => {
		const { bubbleEditionEnabled } = await loadFlag();
		fc.assert(
			fc.property(
				fc.boolean(),
				fc.boolean(),
				fc.option(
					fc.string().filter((k) => k !== 'on' && k !== 'off'),
					{ nil: null }
				),
				(enabled, demoBuild, deviceKey) => {
					expect(bubbleEditionEnabled({ enabled, demoBuild, deviceKey })).toBe(enabled);
				}
			)
		);
	});

	it('production_build_always_follows_the_constant_whatever_the_key', async () => {
		const { bubbleEditionEnabled } = await loadFlag();
		fc.assert(
			fc.property(
				fc.boolean(),
				fc.option(fc.oneof(fc.constant('on'), fc.constant('off'), fc.string()), { nil: null }),
				(enabled, deviceKey) => {
					expect(bubbleEditionEnabled({ enabled, demoBuild: false, deviceKey })).toBe(enabled);
				}
			)
		);
	});
});

describe('bubbleEnabled', () => {
	it('constant_is_a_boolean', async () => {
		const { AZIT_BUBBLE_ENABLED } = await loadFlag();
		expect(typeof AZIT_BUBBLE_ENABLED).toBe('boolean');
	});

	it('production_build_ignores_key_off', async () => {
		vi.stubEnv('VITE_DEMO_ROUTES', '');
		stubStorage(storageWith('off'));
		const { AZIT_BUBBLE_ENABLED, bubbleEnabled } = await loadFlag();
		expect(bubbleEnabled()).toBe(AZIT_BUBBLE_ENABLED);
	});

	it('production_build_ignores_key_on', async () => {
		vi.stubEnv('VITE_DEMO_ROUTES', '');
		stubStorage(storageWith('on'));
		const { AZIT_BUBBLE_ENABLED, bubbleEnabled } = await loadFlag();
		expect(bubbleEnabled()).toBe(AZIT_BUBBLE_ENABLED);
	});

	it('demo_build_without_key_follows_the_constant', async () => {
		vi.stubEnv('VITE_DEMO_ROUTES', '1');
		stubStorage(storageWith(null));
		const { AZIT_BUBBLE_ENABLED, bubbleEnabled } = await loadFlag();
		expect(bubbleEnabled()).toBe(AZIT_BUBBLE_ENABLED);
	});

	it('demo_build_without_storage_follows_the_constant_and_does_not_throw', async () => {
		vi.stubEnv('VITE_DEMO_ROUTES', '1');
		stubStorage(undefined);
		const { AZIT_BUBBLE_ENABLED, bubbleEnabled } = await loadFlag();
		expect(bubbleEnabled()).toBe(AZIT_BUBBLE_ENABLED);
	});

	it('demo_build_with_blocked_storage_follows_the_constant_and_does_not_throw', async () => {
		vi.stubEnv('VITE_DEMO_ROUTES', '1');
		stubStorage(blockedStorage());
		const { AZIT_BUBBLE_ENABLED, bubbleEnabled } = await loadFlag();
		expect(bubbleEnabled()).toBe(AZIT_BUBBLE_ENABLED);
	});
});
