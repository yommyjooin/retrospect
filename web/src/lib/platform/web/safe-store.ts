// 브라우저 저장소를 여는 한곳. 읽는 것부터 막힌 브라우저(사생활 설정 등)에서도 앱이 시작해야 한다(#120 수용 기준 37).

/** 이 문서가 살아 있는 동안만 남는 저장소 */
function memoryStore(): Storage {
	const values = new Map<string, string>();
	return {
		get length() {
			return values.size;
		},
		key: (i) => [...values.keys()][i] ?? null,
		getItem: (k) => values.get(k) ?? null,
		setItem: (k, v) => void values.set(k, String(v)),
		removeItem: (k) => void values.delete(k),
		clear: () => values.clear()
	};
}

/** 열거나 읽을 수 없으면 메모리 저장소. 한 번만 시험하므로 부르는 곳마다 try를 두지 않는다 */
export function browserStore(open: () => Storage): Storage {
	try {
		const store = open();
		store.getItem('probe');
		return store;
	} catch {
		return memoryStore();
	}
}
