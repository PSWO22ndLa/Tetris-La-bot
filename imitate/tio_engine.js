/* 官方引擎載入器：執行時從使用者提供的 tetrio.js 切出遊戲引擎（本 repo 不附 tetrio.js）。跟網站 painter.html 裡的 tioBuild 同一套。 */
/* ---- 官方 TETR.IO 回放（.ttr）----
   官方回放只存「哪一幀按了什麼鍵」＋亂數種子，畫面要用官方引擎重跑才會出來（本站引擎跑不出一模一樣的結果）。
   引擎不放進本站：要看的時候才從 tetr.io 載官方 tetrio.js（經 /tio 轉址），切出遊戲引擎那一段，
   用官方伺服器驗回放的那條路（headless：不畫畫面、不放聲音）一幀一幀跑完整局，
   每 2 幀轉成一張本站回放的快照，交給本站的回放播放器播。
   官方 build 每次改版變數名都會變 → 這裡用特徵字串找出引擎的起訖和要補的幾個外部函式名，不寫死名字。 */
const TIO_SAFE = new Set(['Math', 'Object', 'Array', 'JSON', 'Number', 'String', 'Symbol', 'Map', 'Set', 'WeakMap', 'WeakSet', 'Promise', 'Error', 'TypeError', 'ReferenceError', 'SyntaxError', 'RangeError',
  'parseInt', 'parseFloat', 'isNaN', 'isFinite', 'Infinity', 'NaN', 'undefined', 'Date', 'Boolean', 'Uint8Array', 'Uint16Array', 'Uint32Array', 'Int8Array', 'Int16Array', 'Int32Array', 'Float32Array', 'Float64Array',
  'ArrayBuffer', 'DataView', 'console', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Reflect', 'Proxy', 'BigInt', 'encodeURIComponent', 'decodeURIComponent', 'globalThis', 'Function', 'RegExp',
  'Intl', 'structuredClone', 'queueMicrotask', 'performance', 'TextEncoder', 'TextDecoder', 'Atomics', 'escape', 'unescape']);
function tioBuild(js){
  const cut = () => { throw new Error('ENGINE NOT FOUND'); };
  const a0 = js.indexOf('this._seed=e%2147483647'); if (a0 < 0) cut();
  const a = js.lastIndexOf('class ', a0), o0 = js.indexOf('this.OptionsTemplate={}', a); if (a < 0 || o0 < 0) cut();
  const em = /([A-Za-z_$][\w$]*)\.init\(\),/g; em.lastIndex = o0; const e = em.exec(js); if (!e) cut();
  const src = js.slice(a, e.index) + e[1] + '.init();';
  const cap = re => { const m = src.match(re); if (!m) cut(); return m[1]; };
  const N = {
    typ: cap(/this\.OptionsTemplate\[e\]=t\.default;const n=([\w$]+)\(t\.default\)/),          // typeof 小工具
    clone: cap(/static FormatOptions\(e,t,n=t\.username\)\{if\(t=([\w$]+)\(t\)/),               // 深拷貝
    srv: cap(/IsServer:function\(t=!1\)\{return!\(t\|\|!e\.iom\.IsHeadless\(\)\)\|\|([\w$]+)\(\)/),
    cli: cap(/OnClient:function\(t\)\{e\.iom\.IsHeadless\(\)\|\|([\w$]+)\(t\)/),
    onsrv: cap(/OnServer:function\(t\)\{e\.iom\.IsHeadless\(\)\?t\(\):([\w$]+)\(t\)/),
    set: cap(/void 0!==([\w$]+)&&\(t\.pro=/),                                                    // 玩家設定（只有畫面用得到）
    eq: cap(/!([\w$]+)\.strictShallowEqual\(/),                                                  // fast-equals
    fac: cap(/([\w$]+)=function\(e,t=\{\}\)\{const n=\{W:10,H:20/),                              // 建一局遊戲
    rep: cap(/class ([\w$]+)\{static SLOWEST_PROVISION_SPEED/),                                   // 回放資料
    fm: cap(/\.fm=new ([\w$]+)\(n\)/),
    sfx: cap(/\.sfx=new ([\w$]+)\(n\)/),                                                 // 音效（headless 也會呼叫 Play，只是馬上 return）
    con: cap(/const ([\w$]+)=\{minotypes:\["z","l","o","s","i","j","t"\]/)            // 方塊形狀等常數
  };
  // 引擎碰到的其他外部名字（畫面、聲音、網路…headless 不會真的用到）一律給一個什麼都吞的假物件；引擎寫的全域變數關在 own 裡，不會弄髒本站的 window
  const own = Object.create(null), stubs = Object.create(null);
  const mk = () => { const f = function(){ return p; }; const p = new Proxy(f, { get(t, k){ return k === Symbol.toPrimitive ? () => 0 : k === 'then' ? undefined : k === Symbol.iterator ? function*(){} : p; },
    apply(){ return p; }, construct(){ return p; }, set(){ return true; }, has(){ return true; } }); return p; };
  const scope = new Proxy(own, {
    has(t, k){ return typeof k === 'string' && k !== '__X'; },
    get(t, k){ if (k === Symbol.unscopables) return undefined; if (k in own) return own[k]; if (TIO_SAFE.has(k)) return globalThis[k]; return stubs[k] || (stubs[k] = mk()); },
    set(t, k, v){ own[k] = v; return true; }
  });
  const eq = (x, y) => { if (x === y) return true; if (!x || !y || typeof x !== 'object' || typeof y !== 'object' || Array.isArray(x) !== Array.isArray(y)) return false;
    const kx = Object.keys(x), ky = Object.keys(y); if (kx.length !== ky.length) return false; for (const k of kx) if (!Object.prototype.hasOwnProperty.call(y, k) || x[k] !== y[k]) return false; return true; };
  const pre = `function ${N.typ}(e){const t=Object.prototype.toString.call(e);return ${N.typ}.cached[t]?${N.typ}.cached[t]:${N.typ}.cached[t]=t.substring(8,t.length-1).toLowerCase()}${N.typ}.cached={};` +
    `function ${N.clone}(e){return void 0===e?e:JSON.parse(JSON.stringify(e))}function ${N.srv}(){return!1}function ${N.cli}(e){}function ${N.onsrv}(e){}` +
    `const ${N.set}=__X.set,${N.eq}={strictShallowEqual:__X.eq};`;
  const X = { set: new Proxy({}, { get(o, k){ return o[k] || (o[k] = {}); } }), eq };
  const run = new Function('__S', '__X', `with(__S){${pre}{${src}\n__X.fac=${N.fac};__X.rep=${N.rep};__X.defs=${N.con}.tetrominoes;__X.sfx=${N.sfx};__X.fm=${N.fm};}}`);
  run(scope, X);
  return { fac: X.fac, rep: X.rep, defs: X.defs, sfx: X.sfx, fm: X.fm };
}
if (typeof module !== 'undefined') module.exports = { tioBuild };
