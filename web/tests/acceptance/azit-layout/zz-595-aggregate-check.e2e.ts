// 임시(#595): WebKit 샤드 하나가 실패하면 집계 job "web e2e (WebKit 390)"이 실패하는지 본다. 바로 다음 커밋에서 되돌린다.
import { expect, test } from '@playwright/test';

test('zz_595_webkit_shard_fails_on_purpose', async ({ browserName }) => {
	test.skip(browserName !== 'webkit', 'WebKit 샤드만 일부러 실패시킨다');
	expect(1, '#595 집계 job 확인용 일부러 실패').toBe(2);
});
