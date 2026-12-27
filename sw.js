// 端末に保存したサイトを配る。保存と更新の確認は offline-worker.js がする。
//
// 保存の形（Cache Storage の「offline」）
//   /__offline/file/<中身の印>    ファイルの中身。印が同じなら同じ中身なので、版をまたいで使い回す
//   /__offline/active/<サイト>    いま使っている版のファイル一覧表
//   /__offline/staged/<サイト>    全部そろって、切り替えを待っている版の一覧表
const KEY = '/__offline/', lists = new Map();
const store = () => caches.open('offline');

addEventListener('install', () => skipWaiting());
addEventListener('activate', e => e.waitUntil(clients.claim()));

const active = async site => {
  if (!lists.has(site)) {
    const saved = await (await store()).match(KEY + 'active' + site);
    if (!saved) return;
    lists.set(site, await saved.json());
  }
  return lists.get(site);
};

// /rail-map/… は、そのサイトの保存があればそのサイト。なければ一覧ページ（/）のもの
async function siteOf(url) {
  const first = new URL(url).pathname.match(/^\/[^/]+\//)?.[0], s = await store();
  return first && (await s.match(KEY + 'active' + first) || await s.match(KEY + 'staged' + first)) ? first : '/';
}

const pages = async (site, except) => {
  const all = await clients.matchAll({ type: 'window', includeUncontrolled: true });
  const sites = await Promise.all(all.map(c => siteOf(c.url)));
  return all.filter((c, i) => sites[i] === site && c.id !== except);
};

// 待っている版に切り替える。active を書いてから staged を消す（offline-worker.js の掃除がこの順を当てにしている）
async function promote(site) {
  const s = await store(), next = await s.match(KEY + 'staged' + site);
  if (!next) return;
  await s.put(KEY + 'active' + site, next);
  await s.delete(KEY + 'staged' + site);
  lists.delete(site);
}

async function answer(e) {
  const url = new URL(e.request.url), site = await siteOf(url);
  // 開いている画面の途中で版が変わると新旧が混ざるので、そのサイトの画面が1つもないときだけ切り替える
  if (e.request.mode === 'navigate' && (!await active(site) || !(await pages(site, e.resultingClientId)).length)) await promote(site);
  const list = await active(site), path = decodeURIComponent(url.pathname.slice(site.length));
  const file = list?.files[path === '' || path.endsWith('/') ? path + 'index.html' : path];
  return file && await (await store()).match(KEY + 'file/' + file[0]) || fetch(e.request);
}

addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  // 保存の道具と一覧表は、いつもサーバーから取る。ここに不具合があっても、直した版が必ず届くようにするため
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.searchParams.has('offline') || /\/offline(-worker)?\.js(on)?$/.test(url.pathname)) return;
  e.respondWith(answer(e));
});

// 「新しい版に切り替える」が押された
addEventListener('message', e => {
  if (e.data === 'apply') e.waitUntil((async () => {
    const site = await siteOf(e.source.url);
    await promote(site);
    for (const page of await pages(site)) page.postMessage('reload');
  })());
});
