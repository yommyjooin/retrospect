<!--
  카카오 로그인 버튼(Kakao Developers 디자인 가이드: #FEE500 바탕, 검은 말풍선 심볼, 레이블 #000000 85%, 모서리 12px).
  로그인 시트와 웹 첫 주소 화면(#211)이 같이 쓴다. 우리 주 버튼(.btn.primary: 56px, 먹 테두리, 그림자)과 다르게
  테두리·그림자 없이 52px(보조 높이)로 둔다(system.md 5-1 주 버튼 하나).
-->
<script lang="ts">
	type Props = {
		/** 버튼 글자 */
		label: string;
		/** 카카오로 떠나는 중: 두 번 눌러도 한 번 */
		leaving: boolean;
		onclick: () => void;
	};

	let { label, leaving, onclick }: Props = $props();
</script>

<button type="button" class="kakao" disabled={leaving} aria-busy={leaving} {onclick}>
	<svg class="kakao-symbol" viewBox="0 0 18 18" aria-hidden="true" focusable="false">
		<path
			fill="#000000"
			d="M9 1.5C4.58 1.5 1 4.32 1 7.8c0 2.24 1.49 4.2 3.73 5.32l-.95 3.48c-.08.3.26.54.52.37l4.15-2.74c.18.02.36.02.55.02 4.42 0 8-2.82 8-6.3S13.42 1.5 9 1.5z"
		/>
	</svg>
	<span>{label}</span>
</button>

<style>
	.kakao {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 8px;
		width: 100%;
		min-height: 52px;
		padding: 0 16px;
		border: 0;
		border-radius: 12px;
		background: #fee500;
		color: rgb(0 0 0 / 85%);
		font: 600 var(--fs-3) / var(--lh-ui) system-ui, -apple-system, 'Apple SD Gothic Neo', 'Noto Sans KR', sans-serif;
		cursor: pointer;
	}
	.kakao:disabled {
		cursor: default;
	}
	.kakao-symbol {
		width: 18px;
		height: 18px;
		flex: none;
	}
</style>
