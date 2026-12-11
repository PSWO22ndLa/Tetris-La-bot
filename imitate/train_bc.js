// 模仿學習（behavior cloning）：讓 La bot 的評分網路學某個玩家怎麼選位置
// 用法：bun imitate/train_bc.js imitate/data/mii.json --out imitate/nn_mii.json --init nn.json --epochs 20
// 做法：每一手用 La bot 列出第一層所有選項（這顆／HOLD 那顆 × 所有能放的位置），
//   分數＝La bot 規則版的分數（這手的獎勵＋放完盤面的評分）＋ k × 網路的修正值 r，
//   訓練 r，讓「本人實際放的那個」在 softmax 裡的機率最高。網路架構跟 nn.json（v2／dist）一樣，網站直接能載。
const fs = require('fs');
const C = require('../core.js'), INIT = require('../init.json').init; C.init(INIT);
const W = INIT.W, BH = INIT.BOT_H, VAL = INIT.BOT_VAL, PO = 'IJLOSTZ';
const argv = process.argv.slice(2), opt = { out: 'imitate/nn_style.json', init: 'nn.json', epochs: '20', lr: '0.0005', l2: '0.0001', k: '1', clip: '60', val: '0.15' }, files = [];
for (let i = 0; i < argv.length; i++){ if (argv[i].startsWith('--')) opt[argv[i].slice(2)] = argv[++i]; else files.push(argv[i]); }
const K = +opt.k;
// --ctx 1：每個選項多給 49 個「這手的情境」：接下來 5 顆 NEXT、B2B／combo、這手的攻擊和 spin、用哪顆方塊、待收垃圾
//   （原本網路只看得到放完的盤面和 HOLD，看不到後面要來什麼，所以學不到 mii 為什麼這樣放）
const CTX = opt.ctx === '1', DN = CTX ? 86 : 37, NIN = DN + 240, TOPN = +(opt.top || 0);

// ── 1. 每一手的選項（La bot 第一層）＋本人選的是哪一個 ──
C.setNN({ v: 2, dist: true, k: 0, layers: [{ n: 277, m: 1, w: new Float32Array(277), b: new Float32Array(1) }], ym: 0, ys: 1 });   // k＝0：分數只有規則版
const S = [];                                                              // { s0: Float32Array, den: [], act: [], y, game }
let miss = 0, tot = 0;
for (const f of files){
  const D = JSON.parse(fs.readFileSync(f, 'utf8'));
  // --mirror 1：每一手再左右翻一次當新資料（L↔J、S↔Z 互換），資料量翻倍；翻過的只拿來訓練，不算進驗證
  const MS = { L: 'J', J: 'L', S: 'Z', Z: 'S' }, mt = t => t ? (MS[t] || t) : t;
  const mir = s => ({ ...s, mir: true, b: s.b.map(r => { let o = 0; for (let x = 0; x < W; x++) if (r >> x & 1) o |= 1 << (W - 1 - x); return o; }),
    t: mt(s.t), alt: mt(s.alt), hold: mt(s.hold), q: s.q.map(mt), cells: s.cells.map(k => ((k / W) | 0) * W + (W - 1 - k % W)) });
  for (const s of opt.mirror === '1' ? [...D.samples, ...D.samples.map(mir)] : D.samples){
    tot++;
    const bd = new Uint8Array(W * BH); for (let y = 0; y < BH; y++) for (let x = 0; x < W; x++) if (s.b[y] >> x & 1) bd[y * W + x] = 8;
    const q = [s.t, ...(s.hold ? s.q : [s.alt, ...s.q.slice(1)])].filter(Boolean);
    let kids = C.lbDecide({ bd, hold: s.hold && s.alt ? s.alt : null, q: q.slice(0, 6), bag: [], b2b: s.b2b, combo: s.combo, noBook: true, pend: s.pend, rules: s.rules || (opt.g20 === '1' ? { g20: true } : null), rootList: true });   // 每局自己的規則（All-Spin 等）
    if (!Array.isArray(kids) || kids.length < 2){ miss++; continue; }
    // 本人的結果：放進格子、消行，HOLD 是 s.hold
    const eb = bd.slice(); for (const k of s.cells) eb[k] = VAL[s.t];
    const r = C.lbPlace(eb.map(v => v), { cells: [], type: s.t }), eBits = C.lbToBits(r.b);
    const key = Array.from(eBits).join(','), hk = s.hold || null;
    let y = -1;
    for (let i = 0; i < kids.length; i++) if ((kids[i].hold || null) === hk && Array.from(kids[i].bd).join(',') === key){ y = i; break; }
    if (y < 0){ miss++; continue; }
    if (TOPN && kids.length > TOPN){   // --top N：只留規則分數前 N 名的選項（訓練快很多；本人選的不在裡面就跳過這手）
      const ord = kids.map((c, i) => i).sort((a, b) => kids[b].score - kids[a].score).slice(0, TOPN), ny = ord.indexOf(y);
      if (ny < 0){ miss++; continue; } kids = ord.map(i => kids[i]); y = ny; }
    const s0 = new Float32Array(kids.length), den = [], act = [];
    for (let i = 0; i < kids.length; i++){
      const c = kids[i]; s0[i] = c.score;
      const f30 = C.lbFeatB(c.bd, c.st), d = new Float32Array(DN); d.set(f30); const hi = c.hold ? PO.indexOf(c.hold) : -1; if (hi >= 0) d[30 + hi] = 1;
      if (CTX){ const q = c.q || []; for (let j = 0; j < 5 && j < q.length; j++){ const t = PO.indexOf(q[j]); if (t >= 0) d[37 + j * 7 + t] = 1; }
        const st = c.st || {}, f = c.first || {}, m = f.m || {}; d[72] = st.b2b > 0 ? 1 : 0; d[73] = Math.min(20, Math.max(0, st.b2b || 0)) / 20; d[74] = Math.min(10, Math.max(0, st.combo || 0)) / 10;
        d[75] = Math.min(10, f.atk || 0) / 10; if (m.spin === 1) d[76] = 1; if (m.spin === 2) d[77] = 1; const ti = PO.indexOf(m.type); if (ti >= 0) d[78 + ti] = 1; d[85] = Math.min(10, s.pend || 0) / 10; }
      const a = []; for (let yy = 0; yy < 24 && yy < BH; yy++){ let rr = c.bd[yy]; while (rr){ const bit = rr & -rr, xx = 31 - Math.clz32(bit); if (xx < 10) a.push(DN + yy * 10 + xx); rr ^= bit; } }
      den.push(d); act.push(Int16Array.from(a));
    }
    S.push({ s0, den, act, y, game: f + ':' + s.g + (s.mir ? ':m' : ''), mir: !!s.mir });
  }
}
console.log(`資料：${S.length} 手可用（${tot} 手裡 ${miss} 手對不上 La bot 的選項）`);

// --pure 1：網路自己決定（不靠規則版分數），規則分數另外留著（s.rule）給「沒把握時交給原本的 bot」的比較用
const PURE = opt.pure === '1';
if (PURE) for (const s of S){ s.rule = s.s0; s.s0 = new Float32Array(s.s0.length); }

// ── 2. 驗證集：每一局的最後 15% ──
const byGame = new Map(); S.forEach((s, i) => { if (!byGame.has(s.game)) byGame.set(s.game, []); byGame.get(s.game).push(i); });
const tr = [], va = []; for (const L of byGame.values()){ const cut = Math.floor(L.length * (1 - +opt.val)); L.forEach((i, j) => { if (j < cut) tr.push(i); else if (!S[i].mir) va.push(i); }); }

// ── 3. 溫度：規則版分數的尺度跟「機率」對不上 → 先找一個 τ 讓 r＝0 時的似然最大 ──
const nll = (set, tau, rv) => { let e = 0, top = 0; for (const i of set){ const s = S[i], z = s.s0.map((v, k) => (v + (rv ? K * rv[i][k] : 0)) / tau), m = Math.max(...z); let sum = 0; for (const v of z) sum += Math.exp(v - m); e -= z[s.y] - m - Math.log(sum); if (z.indexOf(Math.max(...z)) === s.y) top++; } return { nll: e / set.length, top1: top / set.length }; };
let tau = 1, bestT = Infinity; if (!PURE) for (const t of [0.5, 1, 2, 3, 5, 8, 12, 20, 30, 50]){ const v = nll(tr, t).nll; if (v < bestT){ bestT = v; tau = t; } }
const base = nll(va, tau);
console.log(`τ＝${tau}；La bot 原本（規則版，只看一層）：驗證集 top-1 ${(base.top1 * 100).toFixed(1)}%，NLL ${base.nll.toFixed(3)}`);

// ── 4. 網路：前兩層從 --init 載（已經學過盤面好壞），最後一層歸零（一開始 r＝0，等於原本的 La bot） ──
let L;
{ const I = JSON.parse(fs.readFileSync(opt.init, 'utf8'));
  L = I.layers.map(l => ({ n: l.n, m: l.m, w: Float32Array.from(l.w), b: Float32Array.from(l.b) }));
  const last = L[L.length - 1]; last.w.fill(0); last.b.fill(0); }
if (CTX && !opt.hid){   // 沿用 nn.json 學過的盤面判斷：舊的 37＋240 欄照位置搬過去，新的 49 欄從 0 開始
  const o = L[0], w = new Float32Array(NIN * o.m);
  for (let j = 0; j < o.m; j++){ for (let k = 0; k < 37; k++) w[j * NIN + k] = o.w[j * 277 + k]; for (let k = 0; k < 240; k++) w[j * NIN + DN + k] = o.w[j * 277 + 37 + k]; }
  L[0] = { n: NIN, m: o.m, w, b: o.b }; }
if (opt.hid){   // --hid N：第一層換成 N 個神經元、隨機初始化（網路大一點，看是不是容量不夠才學不進去）
  let RS2 = 11; const rn = () => { RS2 ^= RS2 << 13; RS2 >>>= 0; RS2 ^= RS2 >>> 17; RS2 ^= RS2 << 5; RS2 >>>= 0; return RS2 / 4294967296 * 2 - 1; };
  const H = +opt.hid, mk = (n, m, sc) => ({ n, m, w: Float32Array.from({ length: n * m }, () => rn() * sc), b: new Float32Array(m) });
  L = [mk(NIN, H, Math.sqrt(6 / 40)), mk(H, 32, Math.sqrt(6 / H)), { n: 32, m: 1, w: new Float32Array(32), b: new Float32Array(1) }]; }
const fwd = (d, a, acts) => {
  const L0 = L[0], h = new Float32Array(L0.m);
  for (let j = 0; j < L0.m; j++){ const off = j * NIN; let s = L0.b[j]; for (let k = 0; k < DN; k++) if (d[k]) s += L0.w[off + k] * d[k]; for (const k of a) s += L0.w[off + k]; h[j] = s > 0 ? s : 0; }
  acts.push(h); let x = h;
  for (let li = 1; li < L.length; li++){ const { n, m, w, b } = L[li], o = new Float32Array(m);
    for (let j = 0; j < m; j++){ let s = b[j]; const off = j * n; for (let k = 0; k < n; k++) s += w[off + k] * x[k]; o[j] = li < L.length - 1 ? (s > 0 ? s : 0) : s; } x = o; acts.push(x); }
  return x[0];
};
const evalR = set => { const out = {}; for (const i of set){ const s = S[i]; out[i] = s.den.map((d, k) => fwd(d, s.act[k], [])); } return out; };
const adam = L.map(l => ({ mw: new Float32Array(l.w.length), vw: new Float32Array(l.w.length), mb: new Float32Array(l.m), vb: new Float32Array(l.m) }));
const lr = +opt.lr, l2 = +opt.l2, B = 32, b1 = .9, b2 = .999; let step = 0, best = base.nll, bestL = null, bad = 0;
let RS = 7; const rnd = () => { RS ^= RS << 13; RS >>>= 0; RS ^= RS >>> 17; RS ^= RS << 5; RS >>>= 0; return RS / 4294967296; };
for (let ep = 0; ep < +opt.epochs; ep++){
  for (let i = tr.length - 1; i > 0; i--){ const j = (rnd() * (i + 1)) | 0; [tr[i], tr[j]] = [tr[j], tr[i]]; }
  for (let s0 = 0; s0 < tr.length; s0 += B){
    const gw = L.map(l => new Float32Array(l.w.length)), gb = L.map(l => new Float32Array(l.m)), bs = Math.min(B, tr.length - s0);
    for (let t = 0; t < bs; t++){
      const s = S[tr[s0 + t]], n = s.den.length, acts = [], r = new Float32Array(n);
      for (let k = 0; k < n; k++){ const a = []; r[k] = fwd(s.den[k], s.act[k], a); acts.push(a); }
      const z = Array.from(s.s0, (v, k) => (v + K * r[k]) / tau), m = Math.max(...z), e = z.map(v => Math.exp(v - m)), sum = e.reduce((a, b) => a + b, 0);
      for (let k = 0; k < n; k++){
        const g = (e[k] / sum - (k === s.y ? 1 : 0)) * K / tau / bs; if (Math.abs(g) < 1e-7) continue;
        let delta = new Float32Array([g]); const A = acts[k];
        for (let li = L.length - 1; li >= 1; li--){ const { n: nn, m: mm, w } = L[li], a = A[li - 1], nd = new Float32Array(nn);
          for (let j = 0; j < mm; j++){ const dj = delta[j]; if (!dj) continue; gb[li][j] += dj; const off = j * nn; for (let q = 0; q < nn; q++){ gw[li][off + q] += dj * a[q]; nd[q] += dj * w[off + q]; } }
          for (let q = 0; q < nn; q++) if (a[q] <= 0) nd[q] = 0; delta = nd; }
        const d = s.den[k], ac = s.act[k];
        for (let j = 0; j < L[0].m; j++){ const dj = delta[j]; if (!dj) continue; gb[0][j] += dj; const off = j * NIN; for (let q = 0; q < DN; q++) if (d[q]) gw[0][off + q] += dj * d[q]; for (const q of ac) gw[0][off + q] += dj; }
      }
    }
    step++; const c1 = 1 - b1 ** step, c2 = 1 - b2 ** step;
    for (let k = 0; k < L.length; k++){ const l = L[k], Ad = adam[k];
      for (let q = 0; q < l.w.length; q++){ const g = gw[k][q] + l2 * l.w[q]; if (!g) continue; Ad.mw[q] = b1 * Ad.mw[q] + (1 - b1) * g; Ad.vw[q] = b2 * Ad.vw[q] + (1 - b2) * g * g; l.w[q] -= lr * (Ad.mw[q] / c1) / (Math.sqrt(Ad.vw[q] / c2) + 1e-8); }
      for (let q = 0; q < l.m; q++){ const g = gb[k][q]; Ad.mb[q] = b1 * Ad.mb[q] + (1 - b1) * g; Ad.vb[q] = b2 * Ad.vb[q] + (1 - b2) * g * g; l.b[q] -= lr * (Ad.mb[q] / c1) / (Math.sqrt(Ad.vb[q] / c2) + 1e-8); } }
  }
  const v = nll(va, tau, evalR(va)), t = nll(tr.slice(0, 1500), tau, evalR(tr.slice(0, 1500)));
  console.log(`epoch ${ep + 1}  訓練 top-1 ${(t.top1 * 100).toFixed(1)}%  驗證 top-1 ${(v.top1 * 100).toFixed(1)}%  NLL ${v.nll.toFixed(3)}`);
  if (v.nll < best - 1e-4){ best = v.nll; bad = 0; bestL = L.map(l => ({ n: l.n, m: l.m, w: Array.from(l.w, x => +x.toFixed(5)), b: Array.from(l.b, x => +x.toFixed(5)) })); } else if (++bad >= 4) break;
}
if (!bestL){ console.log('沒有比原本的 La bot 更像 → 不存'); process.exit(0); }
const fin = (() => { const keep = L; L = bestL.map(l => ({ n: l.n, m: l.m, w: Float32Array.from(l.w), b: Float32Array.from(l.b) })); const r = nll(va, tau, evalR(va)); L = keep; return r; })();
let gate = null;
if (PURE){   // 有把握（網路給第一名的機率 ≥ p）就照網路，沒把握就交給規則版（這裡用一層規則分數代替；遊戲裡是完整搜尋）
  L = bestL.map(l => ({ n: l.n, m: l.m, w: Float32Array.from(l.w), b: Float32Array.from(l.b) })); const R = evalR(va);
  const rows = va.map(i => { const s = S[i], z = R[i].map(v => K * v), m = Math.max(...z), e = z.map(v => Math.exp(v - m)), sum = e.reduce((a, b) => a + b, 0), top = z.indexOf(m);
    const rb = s.rule.indexOf(Math.max(...s.rule)); return { p: e[top] / sum, net: top === s.y, rule: rb === s.y }; });
  console.log('門檻  網路接手的比例  接手時跟本人一樣  合起來跟本人一樣（其他交給規則版）');
  gate = [];
  for (const th of [0, .2, .3, .4, .5, .6, .7, .8]){ const on = rows.filter(r => r.p >= th), acc = on.filter(r => r.net).length / Math.max(1, on.length), all = rows.filter(r => r.p >= th ? r.net : r.rule).length / rows.length;
    gate.push({ th, cover: on.length / rows.length, acc, all }); console.log(`${th.toFixed(1)}   ${(on.length / rows.length * 100).toFixed(0)}%   ${(acc * 100).toFixed(1)}%   ${(all * 100).toFixed(1)}%`); }
}
fs.writeFileSync(opt.out, JSON.stringify({ v: 2, dist: true, k: K, clip: +opt.clip, ym: 0, ys: 1, layers: bestL, feat: NIN, ctx: CTX, top: TOPN, samples: tr.length, style: { files: files.map(f => f.split('/').pop()), tau, baseTop1: base.top1, top1: fin.top1, pure: PURE, gate } }));
console.log(`存好 ${opt.out}：驗證集 top-1 ${(base.top1 * 100).toFixed(1)}% → ${(fin.top1 * 100).toFixed(1)}%`);
