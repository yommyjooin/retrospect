import { describe, expect, it } from 'vitest';
import { inviteUrl } from './invite';

describe('초대 주소', () => {
	it('앱 주소 + /i/{코드}', () => {
		expect(inviteUrl('https://retro.dogu.im', '7K3M-Q9TD')).toBe('https://retro.dogu.im/i/7K3M-Q9TD');
	});
});
