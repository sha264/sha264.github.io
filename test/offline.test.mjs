// 実際の Chrome で、保存・圏外・更新・中断・掃除を確かめる。node --test test/
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { after, before, test } from 'node:test';

const repo = join(import.meta.dirname, '..'), tmp = mkdtempSync(join(tmpdir(), 'offline-')), root = join(tmp, 'site');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json' };
let server, port, chrome, seen = [], block = () => false;

const build = dir => execFileSync('node', [join(repo, '.github/actions/offline/build.mjs'), dir]);
// 架空の地図サイト。画面の版と、データの版が一致しているかを見られる
function publish(version, tiles = 30) {
  const dir = join(root, 'world-map');
  rmSync(dir, { recursive: true, force: true }); mkdirSync(join(dir, 'tiles'), { recursive: true });
  writeFileSync(join(dir, 'index.html'), `<!doctype html><meta charset="utf-8"><title>map ${version}</title><body><script type="module" src="./app.js"></script></body>`);
  writeFileSync(join(dir, 'app.js'), `window.code = '${version}'; window.data = () => fetch('data.json?v=${version}').then(r => r.json());`);
  writeFileSync(join(dir, 'data.json'), JSON.stringify(version));
  for (let i = 0; i < tiles; i++) writeFileSync(join(dir, 'tiles', `${i}.pbf`), `tile ${i}`);
  build(dir);
}

async function online() {
  server = createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    let path = decodeURIComponent(url.pathname); if (path.endsWith('/')) path += 'index.html';
    seen.push(path);
    if (block(path) || !existsSync(join(root, path))) { res.writeHead(block(path) ? 503 : 404); return res.end(); }
    res.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'application/octet-stream', 'cache-control': 'no-cache' });
    res.end(readFileSync(join(root, path)));
  });
  await new Promise(r => server.listen(port ?? 0, '127.0.0.1', r));
  port = server.address().port;
}
const offline = () => { server.closeAllConnections(); return new Promise(r => server.close(r)); };

const until = async (what, fn, ms = 6000) => {
  for (const end = Date.now() + ms; Date.now() < end; await new Promise(r => setTimeout(r, 50))) { const v = await fn().catch(() => null); if (v) return v; }
  throw new Error('時間切れ: ' + what);
};

let devtools;
async function open(path, app = true) {
  const { webSocketDebuggerUrl, id } = await (await fetch(`${devtools}/json/new?about:blank`, { method: 'PUT' })).json();
  const ws = new WebSocket(webSocketDebuggerUrl), waits = new Map(); let n = 0;
  await new Promise(r => ws.onopen = r);
  ws.onmessage = m => { const d = JSON.parse(m.data); waits.get(d.id)?.(d.result ?? d); };
  const send = (method, params = {}) => new Promise(r => { waits.set(++n, r); ws.send(JSON.stringify({ id: n, method, params })); });
  if (app) await send('Emulation.setEmulatedMedia', { features: [{ name: 'display-mode', value: 'standalone' }] });
  await send('Page.enable');
  const page = {
    go: p => send('Page.navigate', { url: `http://127.0.0.1:${port}${p}` }),
    run: async code => { const r = await send('Runtime.evaluate', { expression: `(async () => (${code}))()`, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description); return r.result.value; },
    close: async () => { await fetch(`${devtools}/json/close/${id}`); ws.close(); await new Promise(r => setTimeout(r, 200)); },
  };
  await page.go(path);
  return page;
}
const count = kind => `(await (await caches.open('offline')).keys()).filter(r => r.url.includes('/__offline/${kind}')).length`;
const notice = `[...document.body.children].map(e => e.shadowRoot?.querySelector('p')).find(Boolean)`;
const versions = `window.code + ' ' + await window.data()`;
// 全サイトの保存がそろい、保存の処理が終わるまで待つ
const saved = page => until('保存', () => page.run(`${count('file')} > 0 && !(await navigator.locks.query()).held.length && ${count('staged')} + ${count('active')} >= 2`));

before(async () => {
  execFileSync(join(repo, 'build.sh')); cpSync(join(repo, 'site'), root, { recursive: true });
  publish('v1'); await online();
  const bin = ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome'].find(existsSync);
  chrome = spawn(bin, ['--headless=new', '--no-first-run', '--no-sandbox', '--remote-debugging-port=0', `--user-data-dir=${join(tmp, 'chrome')}`], { stdio: ['ignore', 'ignore', 'pipe'] });
  devtools = await new Promise(r => { let s = ''; chrome.stderr.on('data', d => { s += d; const m = s.match(/ws:\/\/(127[^/]+)/); if (m) r('http://' + m[1]); }); });
});
after(async () => { chrome.kill(); await new Promise(r => chrome.once('exit', r)); if (server.listening) await offline(); rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); });

test('ふつうのブラウザで見ただけなら、何も保存しない', async () => {
  const page = await open('/world-map/', false);
  await until('表示', () => page.run(`window.code === 'v1'`));
  await new Promise(r => setTimeout(r, 500));
  assert.equal(await page.run(`(await caches.keys()).length + (await navigator.serviceWorker.getRegistrations()).length`), 0);
  await page.close();
});

test('一覧をアプリとして開くと全サイトを保存し、圏外でも開ける', async () => {
  let page = await open('/');
  await saved(page); await page.close();
  await offline();
  page = await open('/');
  assert.equal(await until('圏外の一覧', () => page.run(`document.querySelectorAll('a').length > 5 && document.title`)), 'sha264のサイト');
  await page.go('/world-map/');
  assert.equal(await until('圏外の地図', () => page.run(versions)), 'v1 v1');
  assert.equal(await page.run(`(await fetch('tiles/7.pbf')).text()`), 'tile 7'); // 見ていない所も出る
  await page.close(); await online();
});

test('変わったファイルだけ取り、開いている画面は古い版のまま、押すと切り替わり、古いファイルは消える', async () => {
  const page = await open('/world-map/');
  await until('表示', () => page.run(`window.code === 'v1'`)); await saved(page);
  const before = await page.run(count('file'));
  publish('v2'); seen = [];
  await page.go('/'); await until('一覧', () => page.run(`document.title === 'sha264のサイト'`)); await saved(page);
  await until('v2 の待機', () => page.run(`${count('staged/world-map')} === 1`));
  assert.deepEqual(seen.filter(p => p.startsWith('/world-map/') && !p.endsWith('offline.json')).sort(), ['/world-map/app.js', '/world-map/data.json', '/world-map/index.html']);

  // 開いている間に v3 が出る
  await page.go('/world-map/'); await until('v2', () => page.run(`window.code === 'v2'`)); await saved(page);
  publish('v3');
  await page.run(`window.old = 1`);
  // 前の確認がまだ動いていると online は無視されるので、出るまで送る
  await until('お知らせ', () => page.run(`dispatchEvent(new Event('online')) && ${notice}?.textContent.includes('新しい版があります')`));
  assert.equal(await page.run(versions), 'v2 v2');
  await page.run(`${notice}.querySelector('button').click()`);
  await until('切り替え', () => page.run(`!window.old && window.code === 'v3'`));
  assert.equal(await page.run(versions), 'v3 v3');
  await until('掃除', () => page.run(`${count('file')} === ${before}`));
  await page.close();
});

test('更新の途中で切れたら古い版のまま使え、次は続きから取る', async () => {
  publish('v4', 60); block = p => p.endsWith('/data.json'); // 1つだけ取れない
  let page = await open('/world-map/');
  await until('表示', () => page.run(`window.code === 'v3'`));
  await new Promise(r => setTimeout(r, 1500));
  assert.equal(await page.run(count('staged')), 0);
  await page.close(); await offline();
  page = await open('/world-map/');
  assert.equal(await until('圏外の古い版', () => page.run(versions)), 'v3 v3');
  await page.close(); block = () => false; await online();
  page = await open('/');
  await until('v4 の待機', () => page.run(`${count('staged/world-map')} === 1`)); await page.close();
  page = await open('/world-map/');
  assert.equal(await until('v4', () => page.run(versions)), 'v4 v4');
  await page.close();
});

test('たまに失敗するファイルがあっても、取り直して1回で保存し終える', async () => {
  publish('v4b'); const failed = new Set();
  block = p => p.startsWith('/world-map/') && !p.endsWith('offline.json') && !failed.has(p) && failed.add(p);
  const page = await open('/');
  await until('v4b の待機', () => page.run(`${count('staged/world-map')} === 1`));
  assert.ok(failed.size >= 3); block = () => false;
  await page.go('/world-map/');
  assert.equal(await until('v4b', () => page.run(versions)), 'v4b v4b');
  await page.close();
});

test('一覧表と中身が合わないファイルは保存しない', async () => {
  publish('v5'); writeFileSync(join(root, 'world-map/data.json'), '"壊れた版"');
  const page = await open('/world-map/');
  await until('表示', () => page.run(`window.code === 'v4b'`));
  await new Promise(r => setTimeout(r, 1500));
  assert.equal(await page.run(count('staged')), 0);
  assert.equal(await page.run(versions), 'v4b v4b');
  await page.close();
});
