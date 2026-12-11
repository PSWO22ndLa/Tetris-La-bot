// 從官方回放（.ttr）取出「每一手的局面＋本人實際放的位置」，給模仿學習用
// 用法：bun imitate/extract.js --tetrio /path/tetrio.js --out imitate/data/mii.json a.ttr.json b.ttr.json …
// 每一手記：放之前的盤面（最底 BOT_H 行，位元列）、這手放的方塊、另一個選項（HOLD 裡的／下一顆）、HOLD、NEXT、B2B、combo、待收垃圾、放下的格子
const fs = require('fs'), path = require('path');
const { tioBuild } = require('./tio_engine.js');
const INIT = require('../init.json').init, W = INIT.W, BH = INIT.BOT_H;
const argv = process.argv.slice(2), opt = { tetrio: '', out: 'imitate/data/out.json' }, files = [];
for (let i = 0; i < argv.length; i++){ if (argv[i].startsWith('--')) opt[argv[i].slice(2)] = argv[++i]; else files.push(argv[i]); }
const eng = tioBuild(fs.readFileSync(opt.tetrio, 'utf8'));
const PC = { i: 'I', j: 'J', l: 'L', o: 'O', s: 'S', t: 'T', z: 'Z' };
const samples = [], meta = [];
for (const fn of files){
  const J = JSON.parse(fs.readFileSync(fn, 'utf8')), Rp = eng.rep;
  const sl = Rp.prototype.SetLatencyMode, B = new Rp(J.replay);
  B.SetLatencyMode = function(m){ return sl.call(this, Rp.PROVISION_SPEED_LOOKUP[m] ? m : 'xhigh'); };
  const g = new eng.fac('replay', { replay: B });
  g.setGame(Rp.FormatOptions(J.gamemode, B.options, '')); g.setHeadless(true); g.startGame();
  const S = g.state, H = S.board.length, nohold = !!(S.setoptions.zenith_mods || []).includes('nohold');
  // 這局的規則（給 La bot 列選項用）：All-Spin、Warlock（allspin_reversed）、FREEFALL（gravity_reversed＝20G）、No Hold
  const MD = S.setoptions.zenith_mods || [], R0 = {}; if (MD.includes('allspin')) R0.allspin = true; if (MD.includes('allspin_reversed')){ R0.allspin = true; R0.warlock = true; R0.voidPlain = true; }
  if (MD.includes('gravity_reversed')) R0.g20 = true; if (nohold) R0.noHold = true; const rules = Object.keys(R0).length ? R0 : null;
  let n0 = samples.length, skip = 0;
  g.on('lock', piece => {
    const t = PC[piece.type]; if (!t){ skip++; return; }                         // 五連塊等不收
    const def = eng.defs[piece.type].matrix, cells = def.data[piece.r].map(([cx, cy]) => [piece.x + cx - def.dx, Math.ceil(piece.y + cy - def.dy) - (H - BH)]);
    if (cells.some(([x, y]) => y < 0 || y >= BH || x < 0 || x >= W)){ skip++; return; }
    const rows = []; let over = false;
    for (let y = 0; y < BH; y++){ const r = S.board[H - BH + y]; let v = 0; for (let x = 0; x < W; x++) if (r[x]) v |= 1 << x; rows.push(v); }
    for (let y = 0; y < H - BH; y++) if (S.board[y].some(c => c)) over = true;    // 疊超過 BOT_H：bot 看不到，不收
    if (over){ skip++; return; }
    const hold = S.hold ? PC[S.hold] || null : null, q = S.bag.slice(0, 5).map(p => PC[p] || 'I');
    const alt = nohold ? null : (hold || q[0] || null);
    const pend = (S.impendingdamage || []).reduce((a, e) => a + (e && e.amt || 0), 0);
    samples.push({ b: rows, t, alt, hold, q, b2b: (S.stats.btb || 0) - 1, combo: (S.stats.combo || 0) - 1, pend: Math.min(30, pend), atk: (S.stats.garbage && (S.stats.garbage.attack ?? S.stats.garbage.sent)) || 0, cells: cells.map(([x, y]) => y * W + x).sort((a, b) => a - b), g: meta.length, ...(rules ? { rules } : {}) });
  });
  const end = B.GetEndEventFrame();
  for (let f = 0; g.isPlaying() && f <= end + 1; f++) g.doFrame();
  meta.push({ file: path.basename(fn), user: J.users && J.users[0] && J.users[0].username, gamemode: J.gamemode, mods: S.setoptions.zenith_mods || [], n: samples.length - n0, skip });
  console.log(`${path.basename(fn)}  ${meta[meta.length - 1].user}  ${samples.length - n0} 手（略過 ${skip}）`);
}
fs.mkdirSync(path.dirname(opt.out), { recursive: true });
fs.writeFileSync(opt.out, JSON.stringify({ meta, samples }));
console.log(`存好 ${opt.out}：${samples.length} 手`);
