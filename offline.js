// 全サイト共通。公開時に .github/actions/offline が各ページへ差し込む。
// アプリとして開いたとき（または、この端末に保存があるとき）だけ、全サイトを端末に保存して更新を確かめる。
// ふつうのブラウザで見に来ただけの人には、大きなデータを取らせない
(async () => {
  if (!navigator.serviceWorker || !navigator.locks || !self.caches) return;
  const app = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  if (!app && !await caches.has('offline')) return;
  await navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' });
  if (app) navigator.storage?.persist?.(); // 空きが減っても消されにくくする
  navigator.serviceWorker.addEventListener('message', e => { if (e.data === 'reload') location.reload(); });

  let host, timer;
  function show(text, seconds, action) {
    if (!host) {
      host = document.createElement('div');
      host.style.cssText = 'all: initial; position: fixed; inset: auto 0 calc(env(safe-area-inset-bottom, 0px) + 20px); z-index: 2147483647; display: flex; justify-content: center; pointer-events: none';
      host.attachShadow({ mode: 'open' }).innerHTML = `<style>
        p { margin: 0; padding: 0 16px; min-height: 40px; box-sizing: border-box; display: flex; align-items: center; gap: 12px; border-radius: 10px; background: #202020; color: #fff; font: 500 13px/1.4 -apple-system, BlinkMacSystemFont, "Segoe UI", "Hiragino Kaku Gothic ProN", "Noto Sans JP", sans-serif; font-variant-numeric: tabular-nums; box-shadow: 0 2px 12px #0003; }
        button { all: unset; pointer-events: auto; cursor: pointer; margin-right: -16px; padding: 0 16px 0 4px; min-height: 44px; font-weight: 700; color: #a9d3b8; -webkit-tap-highlight-color: transparent; }
        button:focus-visible { outline: 2px solid #a9d3b8; outline-offset: -4px; border-radius: 10px; }
      </style><p role="status"></p>`;
      document.body.append(host);
    }
    const p = host.shadowRoot.querySelector('p');
    p.textContent = text;
    if (action) { const b = document.createElement('button'); b.textContent = action[0]; b.onclick = action[1]; p.append(b); }
    clearTimeout(timer);
    if (seconds) timer = setTimeout(() => { host?.remove(); host = null; }, seconds * 1000);
  }

  const page = location.pathname.match(/^\/[^/]+\//)?.[0] ?? '/', top = page === '/';
  let running = false, checked = 0;
  function check() {
    if (running || document.visibilityState !== 'visible') return;
    running = true; checked = Date.now();
    const worker = new Worker('/offline-worker.js?page=' + page);
    const end = again => { running = false; if (again) setTimeout(check, 60_000); };
    worker.onerror = () => end(false);
    worker.onmessage = ({ data }) => {
      if (data.update) show('新しい版があります', 12, ['切り替える', async () => (await navigator.serviceWorker.ready).active.postMessage('apply')]);
      // 保存の進み具合は一覧ページだけに出す
      if (data.progress && top) show(`端末に保存中 ${Math.floor(data.progress * 100)}%`);
      if (data.done) { if (data.saved && top) show('端末に保存しました。圏外でも開けます', 5); end(false); }
      if (data.busy) end(true);
      if (data.failed) {
        console.warn('端末への保存を中断:', data.reason);
        if (top && host) show(data.failed === 'full' ? '端末の空きが足りず、保存できませんでした' : '保存を中断しました。つながったら続けます', 5);
        end(data.failed === 'network');
      }
    };
  }
  check();
  addEventListener('online', check);
  // 開きっぱなしのときは、1時間以上たって画面に戻ってきたら確かめる
  document.addEventListener('visibilitychange', () => { if (Date.now() - checked > 3600_000) check(); });
})();
