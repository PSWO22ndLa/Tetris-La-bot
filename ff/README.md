# 快轉網站測 La bot

拿網站本身（gridless-tetrio 的 index.html）當對戰環境，不再用自己仿寫的 sim.js：

- `clock.js`：網頁腳本跑之前注入。時鐘、rAF、setTimeout／setInterval 改成遊戲時間，由 `__ffStep(n, dt)` 推進；Math.random 用固定種子
- `ffrun.py`：Playwright 開網站，bot 當場算（寬度、深度固定），跑到死或到上限，印每局和總結

```
python3 -m http.server 8765    # 在放 index.html（存成 g1.html）的資料夾
python3 ff/ffrun.py 種子起點 局數 cap=2500 beam=48 [pps=4.3] [js=額外的設定]
```

`js=window.__FF_DELAY=130` 讓 bot 的答案晚 130ms（遊戲時間）才回來，模擬真實時間裡想的時間；`window.__FF_FRESH=1` 改成想完才用最新盤面算。
2026-12-12 用它找到：想的時間裡垃圾還在變，bot 照舊盤面放 → 頂樓全死（網站 50e6c25 修掉）。
