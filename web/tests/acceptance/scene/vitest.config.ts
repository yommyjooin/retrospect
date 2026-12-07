// 장면 인수 테스트만 돌리는 설정: npx vitest run --config tests/acceptance/scene/vitest.config.ts
// 루트 vite.config.ts의 test.include에 tests/acceptance가 들어가면 npm run test도 이 파일들을 돌린다(README.md).
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
	root: fileURLToPath(new URL('../../..', import.meta.url)),
	test: {
		expect: { requireAssertions: true },
		environment: 'node',
		include: ['tests/acceptance/scene/**/*.test.ts'],
		testTimeout: 60_000
	}
});
