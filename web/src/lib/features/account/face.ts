// 얼굴 바꾸기 요청(계약 answers.md: PUT /me/icon, 검사 순서 1–6). 프로필 읽기는 profile.ts.
// 화면이 고르기 쉬운 결과로 바꾼다. 후보 요청(POST /me/icon-candidates)은 처음 짓기와 같은 `FacePicker`가 부른다.
import { type AccountBinding, send, type ApiResult, type IconChangedWire, type IconWire } from '#lib/api/index.js';
import { authGeneration, startSession } from '#lib/features/auth/index.js';

export type IconChangeResult =
	| { kind: 'ok'; icon: IconWire; changeable: boolean; sentAt: number }
	/** 400 invalid_icon·invalid_body: 웹 잘못이다 */
	| { kind: 'invalid' }
	/** 409 icon_taken: 그 사이 다른 계정이 가져갔거나 잡힌 얼굴 */
	| { kind: 'taken' }
	/** 409 icon_change_unavailable: 변경권이 없다(다른 기기에서 이미 바꿈) */
	| { kind: 'unavailable' }
	/** 409 profile_required: 닉네임 짓기 전 */
	| { kind: 'profile_required' }
	| { kind: 'unauthorized' }
	/** 503·시간 초과·끊김·그 밖 */
	| { kind: 'failed' };

/** PUT /me/icon. 보인 얼굴의 9개 값을 그대로 보낸다. 20초 안에 답이 없으면 끊김과 같다 */
export async function changeIcon(icon: IconWire, account: AccountBinding): Promise<IconChangeResult> {
	const api = await startSession();
	const sentAt = authGeneration();
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), 20_000);
	try {
		const res = await send<IconChangedWire>(api, 'PUT', '/me/icon', {
			body: {
				icon: {
					skin: icon.skin,
					hair_style: icon.hair_style,
					hair_color: icon.hair_color,
					headwear: icon.headwear,
					headwear_color: icon.headwear_color,
					accessory: icon.accessory,
					accessory_color: icon.accessory_color,
					outfit_color: icon.outfit_color,
					scarf_color: icon.scarf_color
				}
			},
			signal: controller.signal,
			account
		});
		return toResult(res, sentAt);
	} catch (error) {
		if (controller.signal.aborted) return { kind: 'failed' };
		throw error;
	} finally {
		clearTimeout(timer);
	}
}

function toResult(res: ApiResult<IconChangedWire>, sentAt: number): IconChangeResult {
	if (res.ok) return { kind: 'ok', icon: res.data.icon, changeable: res.data.icon_changeable, sentAt };
	if (res.status === 401) return { kind: 'unauthorized' };
	if (res.status === 400) return { kind: 'invalid' };
	if (res.status === 409) {
		if (res.error === 'icon_taken') return { kind: 'taken' };
		if (res.error === 'icon_change_unavailable') return { kind: 'unavailable' };
		if (res.error === 'profile_required') return { kind: 'profile_required' };
	}
	return { kind: 'failed' };
}
