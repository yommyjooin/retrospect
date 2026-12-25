// 마당의 움직임 상태(#714 멈춤 단추, #737 F7a 눈 내림, #765): 공개 후 마당과 공개 전 마당이 같이 쓴다.
// 컴포넌트 초기화 중에 부른다(`$effect`를 쓴다). `YardMotion.svelte`가 이 값을 받아 그린다.
export type YardMotionState = {
	/** "정지"를 눌렀다 */
	stopped: boolean;
	/** 멈춤: 단추 또는 큰 시트가 덮음. 별 반짝·눈·살아 있는 마당·내 불빛이 선다 */
	readonly held: boolean;
	/** 느린 기기에서 끈 단계 수(`LivingYard`가 알린다). 1 이상이면 앞 눈 겹을 그리지 않는다 */
	drops: number;
	/** `Scene`의 `snow` 값 */
	readonly snow: 'both' | 'back';
	/** 움직임 줄이기: 움직이는 것도 "정지" 단추도 없다 */
	readonly reduced: boolean;
};

export function createYardMotion(covered: () => boolean): YardMotionState {
	let stopped = $state(false);
	let drops = $state(0);
	let reduced = $state(typeof window === 'undefined' ? true : window.matchMedia('(prefers-reduced-motion: reduce)').matches);
	$effect(() => {
		const query = window.matchMedia('(prefers-reduced-motion: reduce)');
		const on = () => (reduced = query.matches);
		query.addEventListener('change', on);
		return () => query.removeEventListener('change', on);
	});
	return {
		get stopped() {
			return stopped;
		},
		set stopped(v: boolean) {
			stopped = v;
		},
		get held() {
			return stopped || covered();
		},
		get drops() {
			return drops;
		},
		set drops(v: number) {
			drops = v;
		},
		get snow() {
			return drops >= 1 ? 'back' : 'both';
		},
		get reduced() {
			return reduced;
		}
	};
}
