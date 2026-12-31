// 마당 위 기록을 되돌리는 일(#454 QA 9차). `history.go`는 나중에 끝나고 그때까지 `page.state`는 옛 층 목록이다:
// 그사이 옛 목록으로 칸을 다시 세면 같은 칸을 두 번 걷어 마당 밖으로 나간다. 그래서 "몇 칸 뒤로"가 아니라 "남길 층 수"를 적는다.
//
// 목표를 푸는 조건(타이머 없음, `arrived`): 기록 상태가 바뀌었고
//  - 층 수가 가려던 곳 이하다: 도착했다. 그사이 더 낮춘 목표가 있으면 한 번 더 가고, 없으면 푼다.
//  - 층 수가 가려던 곳보다 많다: 사람의 이동(앞으로 등)이 끼었다. 다시 세지 않고 푼다(남아서 다음 뒤로·시트 열기를 막지 않는다).
// 로그아웃 때문에 낮춘 목표는 다시 로그인했으면 더 가지 않는다(새 로그인의 시트를 닫지 않는다).

export class Unwind {
	/** 지금 가고 있는 곳(층 수). null이면 도는 이동이 없다 */
	#issued: number | null = null;
	#plain = Infinity;
	#logout = Infinity;
	/** `go`를 부른 때의 기록 상태. 이 객체 그대로면 아직 바뀐 것이 없다 */
	#from: unknown = null;
	#waiters: (() => void)[] = [];
	readonly #go: (n: number) => void;

	constructor(go: (n: number) => void) {
		this.#go = go;
	}

	/** 도는 이동이 있다. 이동이 끝나기 전의 기록 상태는 곧 떠날 칸의 것이다: 그것에 맞춰 일하지 않는다 */
	get pending(): boolean {
		return this.#issued !== null;
	}

	/** 마당까지 되돌리는 중이다 */
	get toYard(): boolean {
		return this.#issued !== null && Math.min(this.#plain, this.#logout) === 0;
	}

	/** `keep`층만 남기라고 적는다. 도는 이동이 있으면 목표만 낮춘다 */
	request(state: unknown, depth: number, keep: number, forLogout = false): void {
		if (keep < 0 || keep >= depth) return;
		if (forLogout) this.#logout = Math.min(this.#logout, keep);
		else this.#plain = Math.min(this.#plain, keep);
		if (this.#issued === null) this.#start(state, depth, keep);
	}

	/** 기록 상태가 바뀌었을 수 있다 */
	arrived(state: unknown, depth: number, loggedIn: boolean): void {
		if (this.#issued === null || state === this.#from) return;
		if (depth > this.#issued) return this.finish();
		if (loggedIn) this.#logout = Infinity;
		const keep = Math.min(this.#plain, this.#logout);
		if (keep < depth) this.#start(state, depth, keep);
		else this.finish();
	}

	/** 도는 이동이 끝난 뒤에 풀린다 */
	settled(): Promise<void> {
		if (this.#issued === null) return Promise.resolve();
		return new Promise((done) => this.#waiters.push(done));
	}

	finish(): void {
		this.#issued = null;
		this.#plain = this.#logout = Infinity;
		this.#from = null;
		for (const done of this.#waiters.splice(0)) done();
	}

	#start(state: unknown, depth: number, keep: number): void {
		this.#issued = keep;
		this.#from = state;
		this.#go(depth - keep);
	}
}
