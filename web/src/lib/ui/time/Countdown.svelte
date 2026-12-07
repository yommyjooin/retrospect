<!--
  남은 시간 m:ss(web-client-parts.md 4-1·4-3). 클래스 .num(본문체 700 + tabular-nums, system.md 1-5 규칙 6).
  초가 바뀌는 순간에 맞춰 다시 그린다. 화면이 다시 보이면 바로 다시 그린다.
  실시간 알림 영역(aria-live, role=status 등) 안에 두지 않는다. 진행 막대를 그리지 않는다.
-->
<script lang="ts">
	import type { Deadline } from './deadline';

	let { deadline }: { deadline: Deadline } = $props();

	let tick = $state(0);
	const sec = $derived.by(() => {
		void tick; // 다시 그릴 때마다 다시 읽는다.
		return deadline.remainingSec();
	});
	const text = $derived(`${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`);

	$effect(() => {
		const d = deadline;
		let timer: ReturnType<typeof setTimeout> | undefined;
		const redraw = () => {
			// 읽지 않고 쓰기만 한다(effect가 tick을 따라 다시 돌지 않게).
			tick = d.remainingMs();
			if (timer !== undefined) clearTimeout(timer);
			timer = undefined;
			if (d.expired()) return;
			// 다음 초 경계까지 기다린다(남은 ms가 1000의 배수면 1초).
			timer = setTimeout(redraw, d.remainingMs() % 1000 || 1000);
		};
		const onVisible = () => {
			if (document.visibilityState === 'visible') redraw();
		};
		redraw();
		const stopExpire = d.onExpire(redraw);
		document.addEventListener('visibilitychange', onVisible);
		return () => {
			if (timer !== undefined) clearTimeout(timer);
			stopExpire();
			document.removeEventListener('visibilitychange', onVisible);
		};
	});
</script>

<span class="num">{text}</span>

<style>
	.num {
		font: var(--t-body-strong);
		font-variant-numeric: tabular-nums;
	}
</style>
