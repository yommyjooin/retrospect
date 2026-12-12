<!--
  얼굴 장식 동그라미 하나(공개 후 마당·공개일 연출 공용, #282). 48px(그림 42px) 또는 mid 32px(그림 28px, reveal-spec 6절).
  버튼은 바깥에서 감싼다(이 부품은 그림만, aria-hidden).
-->
<script lang="ts">
	import { PersonIcon, type PersonIconValue } from '#lib/scene/index.js';

	type Props = {
		icon: PersonIconValue;
		/** 16–30명 mid: 32px */
		mid?: boolean;
		/** 내 장식(강조색 테두리) */
		mine?: boolean;
		/** 불 켜진 모양(연출에서 막 달린 장식) */
		lit?: boolean;
	};

	let { icon, mid = false, mine = false, lit = false }: Props = $props();
</script>

<span class="ball" class:mid class:mine class:lit aria-hidden="true">
	<PersonIcon {icon} size="face" cell={mid ? 2 : 3} />
</span>

<style>
	.ball {
		width: 48px;
		height: 48px;
		display: grid;
		place-items: center;
		box-sizing: border-box;
		border: 2px solid #1b1530;
		border-radius: 50%;
		background: var(--paper2);
		box-shadow: 0 2px 0 #1b1530;
		overflow: hidden;
	}
	.ball.mid {
		width: 32px;
		height: 32px;
	}
	/* 내 장식: 강조색 테두리(시안 2-1) */
	.ball.mine {
		outline: 3px solid var(--cta);
		outline-offset: 1px;
	}
	.ball.lit {
		box-shadow:
			0 2px 0 #1b1530,
			0 0 0 3px #fff1a8;
	}
</style>
