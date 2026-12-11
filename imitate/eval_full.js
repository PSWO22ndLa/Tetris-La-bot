// 驗收（完整搜尋）：bot 真正打的時候（往後搜幾層）第一手跟本人一樣的比例
// 用法：bun imitate/eval_full.js imitate/data/mii.json --net imitate/nn_pro.json --depth 4 --n 300
const fs = require('fs'); const C = require('../core.js'), INIT = require('../init.json').init; C.init(INIT);
const W = INIT.W, BH = INIT.BOT_H, VAL = INIT.BOT_VAL;
const argv = process.argv.slice(2), opt = { net: '', depth: '4', n: '300', k: '' }, files = [];
for (let i = 0; i < argv.length; i++){ if (argv[i].startsWith('--')) opt[argv[i].slice(2)] = argv[++i]; else files.push(argv[i]); }
if (opt.net){ const N = JSON.parse(fs.readFileSync(opt.net, 'utf8')); N.v = 2; if (opt.k) N.k = +opt.k; C.setNN(N); } else C.setNN(null);
C.LBW.depth = +opt.depth;
const D = JSON.parse(fs.readFileSync(files[0], 'utf8')), byG = new Map(); D.samples.forEach(s => { if (!byG.has(s.g)) byG.set(s.g, []); byG.get(s.g).push(s); });
const va = []; for (const L of byG.values()) va.push(...L.slice(Math.floor(L.length * .85)));
let ok = 0, n = 0; const t0 = Date.now();
for (const s of va.slice(0, +opt.n)){
  const bd = new Uint8Array(W * BH); for (let y = 0; y < BH; y++) for (let x = 0; x < W; x++) if (s.b[y] >> x & 1) bd[y * W + x] = 8;
  const q = [s.t, ...(s.hold ? s.q : [s.alt, ...s.q.slice(1)])].filter(Boolean);
  const d = C.lbDecide({ bd, hold: s.hold && s.alt ? s.alt : null, q: q.slice(0, 6), bag: [], b2b: s.b2b, combo: s.combo, noBook: true, pend: s.pend, rules: null });
  n++; if (d && d.m && d.m.cells.slice().sort((a, b) => a - b).join(',') === s.cells.join(',')) ok++;
}
console.log(`${files[0]} ${opt.net || '規則版'} depth ${opt.depth}${opt.k ? ' k ' + opt.k : ''}：${(ok / n * 100).toFixed(1)}%（${n} 手，${((Date.now() - t0) / n).toFixed(0)}ms/手）`);
