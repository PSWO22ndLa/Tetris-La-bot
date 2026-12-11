// 驗收：某個網路在某人的驗證集（每局最後 15%）上，跟本人選到同一個位置的比例
// 用法：bun imitate/eval_bc.js imitate/data/mii.json --net imitate/nn_pro.json
// （下面沿用 train_bc.js 的資料準備）
// 模仿學習（behavior cloning）：讓 La bot 的評分網路學某個玩家怎麼選位置
// 用法：bun imitate/train_bc.js imitate/data/mii.json --out imitate/nn_mii.json --init nn.json --epochs 20
// 做法：每一手用 La bot 列出第一層所有選項（這顆／HOLD 那顆 × 所有能放的位置），
//   分數＝La bot 規則版的分數（這手的獎勵＋放完盤面的評分）＋ k × 網路的修正值 r，
//   訓練 r，讓「本人實際放的那個」在 softmax 裡的機率最高。網路架構跟 nn.json（v2／dist）一樣，網站直接能載。
const fs = require('fs');
const C = require('../core.js'), INIT = require('../init.json').init; C.init(INIT);
const W = INIT.W, BH = INIT.BOT_H, VAL = INIT.BOT_VAL, PO = 'IJLOSTZ', NIN = 277;
const argv = process.argv.slice(2), opt = { out: 'imitate/nn_style.json', init: 'nn.json', epochs: '20', lr: '0.0005', l2: '0.0001', k: '1', clip: '60', val: '0.15' }, files = [];
for (let i = 0; i < argv.length; i++){ if (argv[i].startsWith('--')) opt[argv[i].slice(2)] = argv[++i]; else files.push(argv[i]); }
const K = +opt.k;

// ── 1. 每一手的選項（La bot 第一層）＋本人選的是哪一個 ──
C.setNN({ v: 2, dist: true, k: 0, layers: [{ n: NIN, m: 1, w: new Float32Array(NIN), b: new Float32Array(1) }], ym: 0, ys: 1 });   // k＝0：分數只有規則版
const S = [];                                                              // { s0: Float32Array, den: [], act: [], y, game }
let miss = 0, tot = 0;
for (const f of files){
  const D = JSON.parse(fs.readFileSync(f, 'utf8'));
  for (const s of D.samples){
    tot++;
    const bd = new Uint8Array(W * BH); for (let y = 0; y < BH; y++) for (let x = 0; x < W; x++) if (s.b[y] >> x & 1) bd[y * W + x] = 8;
    const q = [s.t, ...(s.hold ? s.q : [s.alt, ...s.q.slice(1)])].filter(Boolean);
    const kids = C.lbDecide({ bd, hold: s.hold && s.alt ? s.alt : null, q: q.slice(0, 6), bag: [], b2b: s.b2b, combo: s.combo, noBook: true, pend: s.pend, rules: s.rules || (opt.g20 === '1' ? { g20: true } : null), rootList: true });
    if (!Array.isArray(kids) || kids.length < 2){ miss++; continue; }
    // 本人的結果：放進格子、消行，HOLD 是 s.hold
    const eb = bd.slice(); for (const k of s.cells) eb[k] = VAL[s.t];
    const r = C.lbPlace(eb.map(v => v), { cells: [], type: s.t }), eBits = C.lbToBits(r.b);
    const key = Array.from(eBits).join(','), hk = s.hold || null;
    let y = -1;
    for (let i = 0; i < kids.length; i++) if ((kids[i].hold || null) === hk && Array.from(kids[i].bd).join(',') === key){ y = i; break; }
    if (y < 0){ miss++; continue; }
    const s0 = new Float32Array(kids.length), den = [], act = [];
    for (let i = 0; i < kids.length; i++){
      const c = kids[i]; s0[i] = c.score;
      const f30 = C.lbFeatB(c.bd, c.st), d = new Float32Array(37); d.set(f30); const hi = c.hold ? PO.indexOf(c.hold) : -1; if (hi >= 0) d[30 + hi] = 1;
      const a = []; for (let yy = 0; yy < 24 && yy < BH; yy++){ let rr = c.bd[yy]; while (rr){ const bit = rr & -rr, xx = 31 - Math.clz32(bit); if (xx < 10) a.push(37 + yy * 10 + xx); rr ^= bit; } }
      den.push(d); act.push(Int16Array.from(a));
    }
    S.push({ s0, den, act, y, game: f + ':' + s.g });
  }
}
console.log(`資料：${S.length} 手可用（${tot} 手裡 ${miss} 手對不上 La bot 的選項）`);

// ── 2. 驗證集：每一局的最後 15% ──
const byGame = new Map(); S.forEach((s, i) => { if (!byGame.has(s.game)) byGame.set(s.game, []); byGame.get(s.game).push(i); });
const tr = [], va = []; for (const L of byGame.values()){ const cut = Math.floor(L.length * (1 - +opt.val)); L.forEach((i, j) => (j < cut ? tr : va).push(i)); }

// ── 3. 溫度：規則版分數的尺度跟「機率」對不上 → 先找一個 τ 讓 r＝0 時的似然最大 ──
const nll = (set, tau, rv) => { let e = 0, top = 0; for (const i of set){ const s = S[i], z = s.s0.map((v, k) => (v + (rv ? K * rv[i][k] : 0)) / tau), m = Math.max(...z); let sum = 0; for (const v of z) sum += Math.exp(v - m); e -= z[s.y] - m - Math.log(sum); if (z.indexOf(Math.max(...z)) === s.y) top++; } return { nll: e / set.length, top1: top / set.length }; };
let tau = 1, bestT = Infinity; for (const t of [0.5, 1, 2, 3, 5, 8, 12, 20, 30, 50]){ const v = nll(tr, t).nll; if (v < bestT){ bestT = v; tau = t; } }
const base = nll(va, tau);
console.log(`τ＝${tau}；La bot 原本（規則版，只看一層）：驗證集 top-1 ${(base.top1 * 100).toFixed(1)}%，NLL ${base.nll.toFixed(3)}`);

// ── 用指定網路算 ──
const NET = JSON.parse(fs.readFileSync(opt.net, 'utf8')), L = NET.layers.map(l => ({ n: l.n, m: l.m, w: Float32Array.from(l.w), b: Float32Array.from(l.b) })), KK = NET.k ?? 1, CL = NET.clip || 60;
const fwd = (d, a) => { const L0 = L[0], h = new Float32Array(L0.m);
  for (let j = 0; j < L0.m; j++){ const off = j * NIN; let s = L0.b[j]; for (let k = 0; k < 37; k++) if (d[k]) s += L0.w[off + k] * d[k]; for (const k of a) s += L0.w[off + k]; h[j] = s > 0 ? s : 0; }
  let x = h; for (let li = 1; li < L.length; li++){ const { n, m, w, b } = L[li], o = new Float32Array(m); for (let j = 0; j < m; j++){ let s = b[j]; const off = j * n; for (let k = 0; k < n; k++) s += w[off + k] * x[k]; o[j] = li < L.length - 1 ? (s > 0 ? s : 0) : s; } x = o; }
  return x[0] * (NET.ys || 1) + (NET.ym || 0); };
let top = 0; for (const i of va){ const s = S[i]; let bi = 0, bv = -Infinity; s.den.forEach((d, k) => { const v = s.s0[k] + KK * Math.max(-CL, Math.min(CL, fwd(d, s.act[k]))); if (v > bv){ bv = v; bi = k; } }); if (bi === s.y) top++; }
console.log(`${files.join(' ')}：原本 ${(base.top1 * 100).toFixed(1)}% → ${opt.net} ${(top / va.length * 100).toFixed(1)}%（${va.length} 手）`);
// ── 補充：前 3／前 5 名有沒有本人的選擇、訓練集上的準確度（看有沒有背答案）、平均每手幾個選項 ──
const rank = i => { const s = S[i], sc = s.den.map((d, k) => s.s0[k] + KK * Math.max(-CL, Math.min(CL, fwd(d, s.act[k])))), me = sc[s.y]; return sc.filter(v => v > me).length; };
const rk = va.map(rank), pct = n => (rk.filter(r => r < n).length / va.length * 100).toFixed(1);
const trTop = tr.filter(i => rank(i) === 0).length / tr.length * 100;
console.log(`驗證集：前 1 名 ${pct(1)}%、前 3 名 ${pct(3)}%、前 5 名 ${pct(5)}%；訓練集前 1 名 ${trTop.toFixed(1)}%；平均每手 ${(va.reduce((a, i) => a + S[i].s0.length, 0) / va.length).toFixed(0)} 個選項`);
