<!--
	데모: 모의 데이터 공개 전 장면(이슈 #88). 링크 없음. VITE_DEMO_ROUTES=1 빌드에만 들어간다.
	인수 테스트 tests/acceptance/scene/scene.e2e.ts가 이 화면으로 캔버스 크기와 덮개-그림 맞춤을 본다.
-->
<script lang="ts">
	import { page } from '$app/state';
	import { Scene, type SceneInput } from '#lib/scene/index.js';

	/** 운영 빌드에 데모가 없음을 보는 표식(tests/rules/build-output.test.ts) */
	const DEMO_MARK = 'retrospect-demo-route:scene';

	// 공개 전 10명: 닉네임 있는 사람, 나 하나, 뒷모습(닉네임 없음) 둘. 서버 응답 모양과 같은 값만 둔다(답 본문 없음).
	const NICKNAMES = ['귤껍질', '눈오리', '털실', '단팥', '', '도토리', '모과', '', '몽글', '솔방울'];

	// 검사용 쿼리(tests/e2e/scene-me-tag.e2e.ts): ?names=쉼표로 10개(빈 값 = 닉네임 없음)&me=나 자리(0–9)
	const input: SceneInput = $derived.by(() => {
		const q = page.url.searchParams;
		const names = q.get('names')?.split(',').slice(0, 10) ?? NICKNAMES;
		const me = Number(q.get('me') ?? 2);
		return {
			colorTheme: 'night',
			phase: 'before_reveal',
			people: names.map((name, seat) => ({
				seat,
				isMe: seat === me,
				state: 'waiting',
				...(name ? { nickname: name } : {})
			}))
		};
	});

	let pressed = $state('');
</script>

<div class="demo" data-demo={DEMO_MARK}>
	<Scene {input} onTree={() => (pressed = '트리')} onPerson={(seat) => (pressed = `자리 ${seat}`)} />
	<p class="sr" role="status">{pressed}</p>
</div>

<style>
	.demo {
		position: fixed;
		inset: 0;
		height: 100dvh;
	}
	.sr {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}
</style>
