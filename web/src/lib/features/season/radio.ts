// 고르기 묶음(role=radiogroup)의 화살표 키(WAI-ARIA radio group). 꺼진 칸(aria-disabled)은 건너뛴다.
export function radioKeydown(e: KeyboardEvent): void {
	const keys = ['ArrowDown', 'ArrowRight', 'ArrowUp', 'ArrowLeft'];
	if (!keys.includes(e.key)) return;
	const group = (e.currentTarget as HTMLElement).closest('[role=radiogroup]');
	if (!group) return;
	const radios = [...group.querySelectorAll<HTMLElement>('[role=radio]')].filter(
		(r) => r.getAttribute('aria-disabled') !== 'true'
	);
	const i = radios.indexOf(e.currentTarget as HTMLElement);
	if (i < 0) return;
	e.preventDefault();
	const step = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : -1;
	const next = radios[(i + step + radios.length) % radios.length];
	next?.focus();
	next?.click();
}
