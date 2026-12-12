// 快轉用的假時鐘：在網頁腳本跑之前注入。performance.now／Date.now／rAF／setTimeout／setInterval 全部改成「遊戲時間」，
// 由 window.__ffStep(n, dt) 一格一格推進；Math.random 換成固定種子
(() => {
  const SEED = (window.__FF_SEED >>> 0) || 1;
  let s = SEED; Math.random = () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
  let T = 1000; const D0 = 1.7e12;
  performance.now = () => T; Date.now = () => D0 + T;
  let raf = [], rid = 0; const rafMap = new Map();
  window.requestAnimationFrame = cb => { const id = ++rid; rafMap.set(id, cb); return id; };
  window.cancelAnimationFrame = id => { rafMap.delete(id); };
  let tid = 0; const timers = new Map();
  window.setTimeout = (cb, ms, ...a) => { const id = ++tid; timers.set(id, { at: T + Math.max(0, +ms || 0), cb, a, iv: 0 }); return id; };
  window.setInterval = (cb, ms, ...a) => { const id = ++tid; const iv = Math.max(1, +ms || 1); timers.set(id, { at: T + iv, cb, a, iv }); return id; };
  window.clearTimeout = window.clearInterval = id => { timers.delete(id); };
  const runTimers = () => {
    for (let guard = 0; guard < 1000; guard++){
      let best = null, bid = 0; for (const [id, t] of timers) if (t.at <= T && (!best || t.at < best.at)){ best = t; bid = id; }
      if (!best) return;
      if (best.iv) best.at += best.iv; else timers.delete(bid);
      try { typeof best.cb === 'function' ? best.cb(...best.a) : 0; } catch(e){ console.error('ff timer', e && e.message); }
    }
  };
  window.__ffStep = (n, dt) => {
    for (let i = 0; i < n; i++){
      T += dt; runTimers();
      const cbs = [...rafMap.values()]; rafMap.clear();
      for (const cb of cbs){ try { cb(T); } catch(e){ console.error('ff raf', e && e.message); } }
    }
    return T;
  };
  window.__ffNow = () => T;
})();
