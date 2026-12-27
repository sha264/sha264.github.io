// 全サイトを端末に保存し、変わったファイルだけ取り直す。画面の動きを妨げないよう、別スレッド（Worker）で動く。
// 途中で閉じても、取り終えたファイルは残り、次に開いたとき続きから始まる。保存の形は sw.js の先頭を参照
const KEY = '/__offline/', PARALLEL = 32; // 1つの応答に0.2〜0.3秒かかるので、同時に取る数で全体の速さが決まる
const page = new URL(location).searchParams.get('page');

async function listOf(site) {
  const res = await fetch(site + 'offline.json', { cache: 'no-cache' });
  if (res.status === 404) return null; // 保存の対象にしていないサイト
  if (!res.ok) throw new Error(`${site} ${res.status}`);
  return res.json();
}

async function get(site, path, hash) {
  const res = await fetch(`${site}${path.split('/').map(encodeURIComponent).join('/')}?offline=${hash}`, { cache: 'no-store' });
  if (!res.ok) throw new Error(`${site}${path} ${res.status}`);
  const body = await res.arrayBuffer();
  const digest = [...new Uint8Array(await crypto.subtle.digest('SHA-256', body))].map(b => b.toString(16).padStart(2, '0')).join('');
  // 公開の切り替わりの最中など、一覧表と違う版が届いたら保存しない
  if (!digest.startsWith(hash)) throw new Error(`${site}${path} が一覧表と違う`);
  return new Response(body, { headers: { 'content-type': res.headers.get('content-type') ?? '' } });
}
// 数千個取ると、たまに1つだけ失敗する。全体を止めず、そのファイルだけ取り直す
async function download(store, site, path, hash) {
  for (let wait = 500; ; wait *= 3) {
    let file;
    try { file = await get(site, path, hash); } catch (e) {
      if (wait > 4500) throw e;
      await new Promise(r => setTimeout(r, wait));
      continue;
    }
    return store.put(KEY + 'file/' + hash, file);
  }
}

// どの版からも使われていないファイルを消す。staged を先に読む（逆だと、間に切り替わった版を見落とす）
async function clean(store) {
  const keep = new Set();
  for (const kind of ['staged', 'active'])
    for (const req of await store.keys()) {
      if (!new URL(req.url).pathname.startsWith(KEY + kind)) continue;
      const list = await (await store.match(req))?.json();
      for (const [hash] of Object.values(list?.files ?? {})) keep.add(hash);
    }
  for (const req of await store.keys()) {
    const [, hash] = new URL(req.url).pathname.split(KEY + 'file/');
    if (hash && !keep.has(hash)) await store.delete(req);
  }
}

async function sync() {
  const store = await caches.open('offline'), root = await listOf('/');
  if (!root) return;
  const sites = [...new Set(['/', ...root.sites])];
  const lists = new Map(await Promise.all(sites.map(async site => [site, site === '/' ? root : await listOf(site)])));
  const here = sites.includes(page) ? page : '/';
  const order = sites.filter(s => lists.get(s)).sort((a, b) => (b === here) - (a === here) || lists.get(a).bytes - lists.get(b).bytes);

  const have = new Set((await store.keys()).map(r => new URL(r.url).pathname.split(KEY + 'file/')[1]).filter(Boolean));
  const missing = new Map(order.map(site => [site, Object.entries(lists.get(site).files).filter(([, [hash]]) => !have.has(hash) && have.add(hash))]));
  const total = [...missing.values()].flat().reduce((sum, [, [, size]]) => sum + size, 0);
  let done = 0, told = 0;

  for (const site of order) {
    const queue = missing.get(site);
    await Promise.all(Array.from({ length: PARALLEL }, async () => {
      for (let item; (item = queue.shift());) {
        const [path, [hash, size]] = item;
        try { await download(store, site, path, hash); } catch (e) { queue.length = 0; throw e; }
        done += size;
        if (performance.now() - told > 200) { told = performance.now(); postMessage({ progress: done / total }); }
      }
    }));
    const now = await (await store.match(KEY + 'active' + site))?.json(), list = lists.get(site);
    if (now?.version === list.version) await store.delete(KEY + 'staged' + site);
    else {
      await store.put(KEY + 'staged' + site, new Response(JSON.stringify(list)));
      if (now && site === here) postMessage({ update: true });
    }
  }
  // 一覧から外れたサイトの保存をやめる
  for (const req of await store.keys()) {
    const site = new URL(req.url).pathname.match(/^\/__offline\/(?:active|staged)(\/.*)/)?.[1];
    if (site && !sites.includes(site)) await store.delete(req);
  }
  await clean(store);
  postMessage({ done: true, saved: total > 0 });
}

// 複数の画面で同時に動かさない
navigator.locks.request('offline', { ifAvailable: true }, async lock => {
  if (!lock) return postMessage({ busy: true });
  try { await sync(); } catch (e) {
    const full = e.name === 'QuotaExceededError';
    if (full) await clean(await caches.open('offline')); // 途中まで取った新しい版を捨て、今の版を守る
    postMessage({ failed: full ? 'full' : 'network', reason: String(e) });
  }
}).finally(close);
