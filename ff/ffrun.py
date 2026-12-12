# 快轉網站跑 La bot（照遊戲時間、固定種子）：python3 ffrun.py 種子起點 局數 [cap=1200] [pps=4.3] [beam=32] [depth=6] [alt=0] [js=額外設定] [page=g1.html]
import sys, json, time
from playwright.sync_api import sync_playwright
a = dict(x.split('=', 1) for x in sys.argv[3:] if '=' in x)
seed0, n = int(sys.argv[1]), int(sys.argv[2])
cap = int(a.get('cap', 1200)); pps = float(a.get('pps', 4.3)); beam = int(a.get('beam', 32)); depth = int(a.get('depth', 6)); alt = float(a.get('alt', 0)); js = a.get('js', ''); page = a.get('page', 'g1.html'); mode = a.get('mode', 'classic'); delay = a.get('delay', '0')
CLOCK = open('/tmp/claude-0/ff/clock.js').read()
out = []
with sync_playwright() as p:
    b = p.chromium.launch()
    for g in range(n):
        seed = seed0 + g
        pg = b.new_page(viewport={'width': 1280, 'height': 800}); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.add_init_script(f"window.__FF_SEED={seed}; localStorage.setItem('bp:labotMode','{mode}'); localStorage.setItem('bp:splash','0'); sessionStorage.setItem('sl:joined','1'); localStorage.setItem('bp:muted','1');")
        pg.add_init_script(CLOCK)
        pg.goto('http://localhost:8765/' + page, wait_until='load')
        for _ in range(40): pg.evaluate("()=>__ffStep(10, 1000/60)")
        t0 = time.time()
        pg.evaluate("""([pps, beam, depth, alt, js]) => {
          window.__S = { atk: 0, t: {}, recv0: 0 };
          draw = () => {}; drawNow = () => {};                       // 不畫：快轉只要遊戲邏輯
          demoRequest = function(o, cb){ const kb = LBW.beam, kd = LBW.depth; LBW.beam = beam; LBW.depth = depth; let r; try { r = lbDecide({ ...o, deadline: 0 }); } finally { LBW.beam = kb; LBW.depth = kd; } if (window.__FF_DELAY) setTimeout(() => { if (window.__FF_FRESH){ const { bd } = demoBoard(); const o2 = { ...o, bd, pend: climbPending() }; const kb = LBW.beam, kd = LBW.depth; LBW.beam = beam; LBW.depth = depth; try { r = lbDecide({ ...o2, deadline: 0 }); } finally { LBW.beam = kb; LBW.depth = kd; } } cb(r); }, window.__FF_DELAY); else cb(r); };
          const oc = climbSend; climbSend = function(x){ if (x > 0) __S.atk += x; return oc.apply(this, arguments); };
          const ol = climbOnLock; climbOnLock = function(res){ const r = ol.apply(this, arguments); try { if (res.cleared){ const k = (res.spin ? (res.spin.mini ? 'm' : 'S') + res.spin.type : 'c') + res.cleared; __S.t[k] = (__S.t[k] || 0) + 1; } } catch(e){} return r; };
          if (js) (0, eval)(js);
          pickedMods.clear(); setScreen('modsel'); demoStart('qp', pps);
          if (alt) setTimeout(() => { climb.alt = alt; }, 3500);
        }""", [pps, beam, depth, alt, js])
        st = None
        while True:
            st = pg.evaluate(f"""() => {{ __ffStep(120, 1000/60); return {{ pcs: climb ? climb.pieces|0 : 0, over: !climb || !!climb.over, alt: climb ? Math.round(climb.alt) : 0, secs: climb ? climb.elapsed/1000 : 0, atk: __S.atk, recv: climb ? climb.recv : 0, t: __S.t, mb: climb ? climb.maxB2B|0 : 0, wl: window.__WL || '' }}; }}""")
            if st['over'] or st['pcs'] >= cap: break
        st['seed'] = seed; st['wall'] = round(time.time() - t0, 1); st['dead'] = st['over'] and st['pcs'] < cap; st['errs'] = errs[:2]
        out.append(st); print(json.dumps({k: st[k] for k in ['seed', 'pcs', 'dead', 'alt', 'secs', 'atk', 'recv', 'wall', 'errs', 'wl']}), flush=True)
        pg.close()
    b.close()
P = sum(s['pcs'] for s in out); T = {}
for s in out:
    for k, v in s['t'].items(): T[k] = T.get(k, 0) + v
print('SUMMARY', json.dumps({'games': n, 'avgPieces': round(P / n, 1), 'app': round(sum(s['atk'] for s in out) / P, 3), 'deaths': sum(1 for s in out if s['dead']), 'avgAlt': round(sum(s['alt'] for s in out) / n), 'tally': ' '.join(f"{k}:{v / P * 100:.1f}" for k, v in sorted(T.items(), key=lambda kv: -kv[1])[:8])}))
