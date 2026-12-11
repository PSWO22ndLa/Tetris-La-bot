// 價值學習：從真人錄影學「這種盤面，本人接下來 N 顆打出多少攻擊」
// 用法：bun imitate/value.js --n 8 --out data_val/pro.json a.json b.json …（a.json 是 extract.js 的輸出，要有 atk 欄位）
// 輸出格式跟 data3/*.json 一樣（X：{f 30 特徵, b 盤面 24 列, h HOLD}, y），直接給 train.js 練
const fs = require('fs');
const C = require('../core.js'), INIT = require('../init.json').init; C.init(INIT); C.lbTables();
const argv = process.argv.slice(2), opt = { n: '8', out: 'imitate/data_val/val.json' }, files = [];
for (let i = 0; i < argv.length; i++){ if (argv[i].startsWith('--')) opt[argv[i].slice(2)] = argv[++i]; else files.push(argv[i]); }
const N = +opt.n, PO = 'IJLOSTZ', X = [], y = [];
for (const f of files){
  const D = JSON.parse(fs.readFileSync(f, 'utf8')), G = new Map();
  for (const s of D.samples){ if (!G.has(s.g)) G.set(s.g, []); G.get(s.g).push(s); }
  for (const L of G.values()) for (let i = 1; i + N < L.length; i++){
    const s = L[i];                                                     // 第 i 手放之前的盤面＝第 i−1 手放完的結果
    if (s.rules) continue;                                              // 只收一般規則的局
    const b = Array.from({ length: 24 }, (_, k) => s.b[k] || 0);
    X.push({ f: Array.from(C.lbFeatB(Uint32Array.from(s.b), { b2b: s.b2b, combo: s.combo })), b, h: s.hold ? PO.indexOf(s.hold) : -1 });
    y.push(L[i + N].atk - s.atk);
  }
}
fs.mkdirSync(require('path').dirname(opt.out), { recursive: true });
const m = y.reduce((a, b) => a + b, 0) / y.length;
fs.writeFileSync(opt.out, JSON.stringify({ X, y, stats: { n: y.length, N, mean: m } }));
console.log(`存好 ${opt.out}：${y.length} 筆，接下來 ${N} 顆平均攻擊 ${m.toFixed(2)}（每顆 ${(m / N).toFixed(2)}）`);
