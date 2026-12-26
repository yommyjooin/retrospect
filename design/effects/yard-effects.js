// 마당 효과 부품. 효과 하나 = 순수 함수 하나: 같은 시각과 같은 씨앗이면 같은 그림이다.
// 좌표는 휴대폰 마당의 칸(가로 65, 세로 128)이다. DOM과 시계를 모른다. 부르는 쪽이 시각(ms)을 준다.
// 시즌은 효과의 목록만 갖는다: { before: [{ id, level }], after: [...] }. 목록이 비면 효과가 없다.
// 자리(slot)마다 하나만 켠다. 그리는 순서: sky → back → 오브제 → object → air → ground → 사람 → 팻말.
const W = 65, H = 128, GROUND = 85, CX = 32, OBJ_TOP = 15, OBJ_BOTTOM = 83, TAU = Math.PI * 2;
export const SLOTS = [
  ['sky', '하늘'], ['back', '오브제 뒤'], ['object', '오브제'], ['air', '공기'], ['ground', '바닥'], ['once', '공개 순간 한 번']
];
export const MAX_ON = 4;
const rnd = (n) => { let x = Math.imul((n + 1) ^ 0x9e3779b9, 0x85ebca6b); x ^= x >>> 13; x = Math.imul(x, 0xc2b2ae35); return ((x ^ (x >>> 16)) >>> 0) / 4294967296; };
const each = (n, f) => { for (let i = 0; i < n; i++) f(i, rnd(i * 7 + 1), rnd(i * 7 + 2), rnd(i * 7 + 3), rnd(i * 7 + 4)); };
const many = (lv, a, b) => (lv === 1 ? a : b);
const plus = (p, x, y, c, a) => { p(x, y, c, a); p(x - 1, y, c, a * .7); p(x + 1, y, c, a * .7); p(x, y - 1, c, a * .7); p(x, y + 1, c, a * .7); };
// 떨어지거나 떠오르는 것: 화면을 한 바퀴 돌아 처음으로 온다
const drift = (t, r1, r2, sec, up) => { const k = (t / 1000 / sec + r2) % 1; return [r1 * W, (up ? 1 - k : k) * (H + 8) - 4, k]; };

export const EFFECTS = {
  // ---------- 하늘
  stars: { slot: 'sky', name: '별 반짝임', when: '밤', draw({ p, t, lv }) { each(many(lv, 16, 30), (i, a, b, c) => { const k = .35 + .65 * Math.abs(Math.sin(t / 1400 + c * TAU)); p(a * W, b * 46, '#FFF6D0', k); if (c > .8) plus(p, a * W, b * 46, '#FFF6D0', k * .8); }); } },
  meteor: { slot: 'sky', name: '별똥별', when: '밤', draw({ p, t, lv }) { const P = many(lv, 9000, 5000), n = Math.floor(t / P), k = (t % P) / 900; if (k > 1) return; const x = 50 - rnd(n) * 22, y = 4 + rnd(n + 50) * 14; for (let i = 0; i < 9; i++) p(x - k * 30 + i, y + k * 16 - i * .55, '#FFF6D0', (1 - i / 9) * (1 - k * .6)); } },
  clouds: { slot: 'sky', name: '흐르는 구름', when: '낮', draw({ p, t, lv }) { each(many(lv, 2, 4), (i, a, b, c) => { const x = ((a + t / 1000 / (70 + c * 40)) % 1) * (W + 30) - 24, y = 14 + b * 30, s = 10 + c * 8; p(x, y + 2, '#FFFFFF', .72, s, 3); p(x + 3, y, '#FFFFFF', .72, s * .5, 2); p(x, y + 5, '#C8DCF0', .6, s, 1); }); } },
  aurora: { slot: 'sky', name: '오로라', when: '밤', draw({ p, t, lv }) { for (let x = 0; x < W; x++) { const y = 20 + 6 * Math.sin(x / 9 + t / 2600) + 3 * Math.sin(x / 4 - t / 3400), h = 12 + 5 * Math.sin(x / 7 - t / 1900); for (let j = 0; j < h; j += 2) p(x, y + j, j < h * .4 ? '#8CF5C8' : '#A08CF0', many(lv, .3, .5) * (1 - j / h), 1, 2); } } },
  lanterns: { slot: 'sky', name: '떠오르는 풍등', when: '밤', draw({ p, t, lv }) { each(many(lv, 5, 9), (i, a, b, c) => { const k = (t / 1000 / (26 + c * 12) + b) % 1, x = a * 58 + 2 + 2 * Math.sin(t / 1800 + c * 9), y = 66 - k * 74, f = Math.min(1, k * 6); p(x - 1, y - 1, '#FFB45A', .22 * f, 6, 7); p(x, y, '#FF9A4A', f, 4, 4); p(x + 1, y + 1, '#FFE9A0', f, 2, 3); p(x + 1, y + 4, '#A8503A', f, 2, 1); }); } },
  fireworks: { slot: 'sky', name: '작은 불꽃', when: '밤', draw({ p, t, lv }) { const P = many(lv, 3200, 1900), Q = ['#FF9AB4', '#FFE27A', '#8CD8FF', '#B8F0C0']; for (let m = 0; m < 2; m++) { const u = t + m * P / 2, n = Math.floor(u / P) * 2 + m, k = (u % P) / 1700; if (k > 1) continue; const x = 8 + rnd(n) * 49, y = 10 + rnd(n + 90) * 22; for (let i = 0; i < 12; i++) { const r = (3 + 8 * Math.sqrt(k)) * (i % 2 ? 1 : .6); p(x + r * Math.cos(i / 12 * TAU), y + r * Math.sin(i / 12 * TAU) + k * k * 4, Q[n % 4], 1 - k); } } } },
  // ---------- 오브제 뒤
  glow: { slot: 'back', name: '숨 쉬는 빛', when: '공개 전에 어울림', draw({ p, t, lv }) { const k = .5 + .5 * Math.sin(t / 1500), R = 30 + 3 * k; for (let y = -34; y <= 34; y++) for (let x = -34; x <= 34; x++) { const d = Math.hypot(x, y) / R; if (d < 1) p(CX + x, 50 + y, '#FFE9A0', (d < .45 ? .5 : d < .75 ? .3 : .15) * many(lv, .75, 1.2) * (.65 + .35 * k)); } } },
  rays: { slot: 'back', name: '퍼지는 빛살', when: '공개 후에 어울림', draw({ p, t, lv }) { for (let y = 2; y < 86; y++) for (let x = 0; x < W; x++) { const a = Math.atan2(y - 48, x - CX) + t / 14000, d = Math.hypot(x - CX, y - 48); if (((a / TAU * 12) % 1 + 1) % 1 < .5 && d > 8) p(x, y, '#FFF1A8', many(lv, .26, .42) * Math.max(0, 1 - d / 52)); } } },
  // ---------- 오브제
  peek: { slot: 'object', name: '들썩임', when: '공개 전에 어울림', move({ t, lv }) { const P = many(lv, 5200, 3000), k = (t % P) - (P - 750); return k >= 0 ? [[0, -1], [1, 0], [0, -1], [-1, 0], [0, -1], [0, 0]][Math.floor(k / 125)] : [0, 0]; } },
  shine: { slot: 'object', name: '훑고 가는 빛', when: '언제나', draw({ p, t, lv, cells }) { const k = (t % many(lv, 5600, 3400)) / 1300; if (k > 1) return; const s = k * 150 - 10; for (const [x, y] of cells) { const d = x + y - s; if (d > 0 && d < 9) p(x, y, '#FFFFFF', d < 6 ? .5 : .25); } } },
  twinkle: { slot: 'object', name: '둘레 반짝임', when: '언제나', draw({ p, t, lv }) { each(many(lv, 6, 11), (i, a, b, c) => { const k = Math.sin(t / 700 + c * TAU), g = i / many(lv, 6, 11) * TAU; if (k > 0) plus(p, CX + (27 + a * 4) * Math.cos(g), 48 + (32 + b * 4) * Math.sin(g), i % 3 ? '#FFE27A' : '#FFFFFF', k); }); } },
  notes: { slot: 'object', name: '떠오르는 음표', when: '언제나', draw({ p, t, lv }) { each(many(lv, 3, 6), (i, a, b, c) => { const k = (t / 5200 + i / many(lv, 3, 6)) % 1, x = (i % 2 ? 48 : 9) + a * 6 + 2 * Math.sin(k * 9), y = 58 - k * 44, q = ['#FF9AB4', '#FFE27A', '#8CD8FF'][i % 3], f = Math.min(1, k * 5, (1 - k) * 4); ['..KKKKK', '..KCCCK', '..KCKKK', '..KCK..', 'KKKCK..', 'KCCCK..', 'KCCCK..', 'KKKKK..'].forEach((r, j) => [...r].forEach((m, n) => { if (m !== '.') p(Math.round(x) + n, Math.round(y) + j, m === 'K' ? '#1B1530' : q, f); })); }); } },
  // ---------- 공기
  snow: { slot: 'air', name: '눈', when: '겨울', draw({ p, t, lv }) { each(many(lv, 26, 54), (i, a, b, c) => { const [x, y] = drift(t, a, b, 13 + c * 9); p((x + 2 * Math.sin(t / 1500 + c * 9) + W) % W, y, '#FFFFFF', .9, c > .75 ? 2 : 1, c > .75 ? 2 : 1); }); } },
  rain: { slot: 'air', name: '비', when: '비 온 날', draw({ p, t, lv }) { each(many(lv, 18, 36), (i, a, b, c) => { const [x, y] = drift(t, a, b, 1.6 + c * .8); p(x, y, '#C8E4FF', .6, 1, 3); }); } },
  petals: { slot: 'air', name: '꽃잎', when: '봄', draw({ p, t, lv }) { each(many(lv, 14, 28), (i, a, b, c) => { const [x, y] = drift(t, a, b, 11 + c * 8), f = Math.floor(t / 375 + c * 9) % 2; p((x + 6 * Math.sin(t / 1700 + c * 9) + W) % W, y, c > .5 ? '#FFC4D4' : '#FF9AB4', .95, f ? 2 : 1, f ? 1 : 2); }); } },
  leaves: { slot: 'air', name: '낙엽', when: '가을', draw({ p, t, lv }) { each(many(lv, 11, 22), (i, a, b, c) => { const [x, y] = drift(t, a, b, 10 + c * 8), X = (x + 8 * Math.sin(t / 1500 + c * 9) + W) % W, q = ['#F0803A', '#E8485A', '#F5C842'][i % 3], f = Math.floor(t / 375 + c * 9) % 2; p(X, y, q, .95, f ? 3 : 2, f ? 1 : 2); p(X + (f ? 3 : 1), y + (f ? 0 : 2), '#8A5030', .9); }); } },
  fireflies: { slot: 'air', name: '반딧불이', when: '여름밤', draw({ p, t, lv }) { each(many(lv, 9, 18), (i, a, b, c) => { const x = a * W + 5 * Math.sin(t / 2300 + c * 9), y = 34 + b * 54 + 4 * Math.sin(t / 1700 + a * 9), k = Math.max(0, Math.sin(t / 900 + c * TAU)); p(x - 1, y - 1, '#D8FF7A', .3 * k, 3, 3); p(x, y, '#FBFFC8', k); }); } },
  bubbles: { slot: 'air', name: '물방울', when: '바다', draw({ p, t, lv }) { each(many(lv, 9, 18), (i, a, b, c) => { const [x, y] = drift(t, a, b, 12 + c * 9, true), X = x + 2 * Math.sin(t / 900 + c * 9), s = c > .6 ? 3 : 2; p(X, y, '#D8F4FF', .55, s, s); p(X, y, '#FFFFFF', .95); }); } },
  motes: { slot: 'air', name: '빛가루', when: '언제나', draw({ p, t, lv }) { each(many(lv, 14, 28), (i, a, b, c) => { const [x, y, k] = drift(t, a, b, 16 + c * 12, true); p(x + 3 * Math.sin(t / 1900 + c * 9), y, '#FFE9A0', .95 * Math.sin(k * Math.PI)); }); } },
  // ---------- 바닥
  bunny: { slot: 'ground', name: '지나가는 토끼', when: '언제나', draw({ p, t, lv }) { const P = many(lv, 14000, 9000), k = (t % P) / 6500; if (k > 1) return; const h = Math.floor(t / 250) % 2, x = Math.round(k * (W + 16)) - 13; ['......KK.KK.', '......KPKPK.', '......KWKWK.', '.KKKKKKWWWWK', 'KWWWWWWWWKWK', 'KWWWWWWWWWPK', '.KWWWWWWWWK.', '..KWKKKWKK..'].forEach((r, y) => [...r].forEach((m, n) => { if (m !== '.') p(x + n, 82 - h + y, { K: '#1B1530', W: '#FFFFFF', P: '#FF9AB4' }[m]); })); } },
  butterflies: { slot: 'ground', name: '나비', when: '낮', draw({ p, t, lv }) { each(many(lv, 2, 4), (i, a, b, c) => { const x = 6 + ((a + t / 1000 / (24 + c * 10)) % 1) * 54, y = 70 + b * 12 + 5 * Math.sin(t / 800 + c * 9), q = ['#FF9AB4', '#FFE27A', '#8CD8FF', '#C8A8FF'][i], f = Math.floor(t / 250 + i) % 2; p(x, y, '#1B1530', 1, 1, 3); if (f) { p(x - 2, y - 1, q, 1, 2, 3); p(x + 1, y - 1, q, 1, 2, 3); } else { p(x - 1, y - 1, q, 1, 1, 3); p(x + 1, y - 1, q, 1, 1, 3); } }); } },
  footlights: { slot: 'ground', name: '바닥 등불', when: '밤', draw({ p, t, lv }) { const n = many(lv, 4, 6); for (let i = 0; i < n; i++) { const x = 3 + i * (W - 9) / (n - 1), y = 82, k = .75 + .25 * Math.sin(t / 420 + i * 2); p(x - 2, y - 2, '#FFC85A', .2 * k, 8, 8); p(x + 1, y - 1, '#1B1530', 1, 2, 1); p(x, y, '#1B1530', 1, 4, 6); p(x + 1, y + 1, '#FFB45A', 1, 2, 4); p(x + 1, y + 2, '#FFF1A8', k, 2, 2); } } },
  // ---------- 공개 순간 한 번(6초 뒤 끝난다)
  confetti: { slot: 'once', name: '색종이', when: '공개 후', draw({ p, since, lv }) { if (since > 6000) return; each(many(lv, 40, 80), (i, a, b, c, d) => { const s = since / 1000 - d * .8; if (s < 0) return; const y = -6 + s * (16 + c * 12), x = a * W + 4 * Math.sin(s * 3 + b * 9), f = Math.floor(s * 6 + i) % 2; p(x, y, ['#FF9AB4', '#FFE27A', '#8CD8FF', '#9AE4B8', '#C8A8FF'][i % 5], Math.min(1, (6000 - since) / 900), f ? 2 : 1, f ? 1 : 2); }); } }
};

// 배경마다의 추천 조합. 시즌이 목록을 정하지 않으면 이것을 쓴다
export const RECIPES = {
  'after-rain': { before: ['rain', 'glow', 'peek'], after: ['butterflies', 'twinkle', 'rays', 'confetti'] },
  'autumn-field': { before: ['leaves', 'glow', 'peek'], after: ['lanterns', 'leaves', 'twinkle', 'confetti'] },
  beach: { before: ['clouds', 'shine', 'motes'], after: ['clouds', 'rays', 'notes', 'confetti'] },
  desk: { before: ['meteor', 'motes', 'glow'], after: ['stars', 'rays', 'twinkle', 'confetti'] },
  festival: { before: ['footlights', 'motes', 'peek'], after: ['fireworks', 'footlights', 'twinkle', 'confetti'] },
  'firefly-forest': { before: ['fireflies', 'glow', 'peek'], after: ['fireflies', 'stars', 'twinkle', 'confetti'] },
  harbor: { before: ['clouds', 'glow', 'shine'], after: ['clouds', 'rays', 'notes', 'confetti'] },
  moon: { before: ['meteor', 'glow', 'peek'], after: ['stars', 'rays', 'motes', 'confetti'] },
  'snow-mountain': { before: ['snow', 'glow', 'bunny'], after: ['aurora', 'snow', 'twinkle', 'confetti'] },
  'spring-field': { before: ['petals', 'butterflies', 'peek'], after: ['petals', 'rays', 'twinkle', 'confetti'] },
  town: { before: ['footlights', 'glow', 'peek'], after: ['footlights', 'rays', 'notes', 'confetti'] },
  undersea: { before: ['bubbles', 'glow', 'shine'], after: ['bubbles', 'rays', 'twinkle', 'confetti'] },
  'windy-hill': { before: ['clouds', 'petals', 'peek'], after: ['clouds', 'butterflies', 'rays', 'confetti'] }
};

/** 한 장면의 효과를 자리 순서로 그린다. scene: { t, since, list: [{id, level}], put(x,y,색,투명도=1,폭=1,높이=1), cells } */
export function drawSlot(slot, scene) {
  for (const { id, level } of scene.list) { const e = EFFECTS[id]; if (e && e.slot === slot && e.draw) e.draw({ p: scene.put, t: scene.t, since: scene.since, lv: level, cells: scene.cells }); }
}
/** 오브제가 움직인 칸 [dx, dy] */
export function objectMove({ t, list }) {
  const q = list.find((o) => EFFECTS[o.id]?.move); return q ? EFFECTS[q.id].move({ t, lv: q.level }) : [0, 0];
}
/** 목록에 넣고 빼기. 같은 자리에 있던 것은 빠진다. 넷이 차 있으면 가장 먼저 넣은 것이 빠진다. 모르는 id는 넣지 않고, 목록에 있던 모르는 id는 그대로 둔다 */
export function toggle(list, id, level = 1) {
  if (list.some((o) => o.id === id)) return list.filter((o) => o.id !== id);
  if (!EFFECTS[id]) return list;
  const kept = list.filter((o) => EFFECTS[o.id]?.slot !== EFFECTS[id].slot), on = kept.filter((o) => EFFECTS[o.id]);
  return [...(on.length >= MAX_ON ? kept.filter((o) => o !== on[0]) : kept), { id, level }];
}
