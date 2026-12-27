// 使い方: node build.mjs <公開するフォルダ>
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const dir = process.argv[2], TAG = '<script src="/offline.js" defer></script>';
const sha = data => createHash('sha256').update(data).digest('hex').slice(0, 20);
// 保存の道具そのものは一覧に入れない（理由は sw.js の fetch）
const TOOLS = new Set(['sw.js', 'offline.js', 'offline-worker.js', 'offline.json']);

const files = {};
let bytes = 0;
for (const f of readdirSync(dir, { recursive: true, withFileTypes: true })) {
  const full = join(f.parentPath, f.name), path = relative(dir, full).split(sep).join('/');
  if (!f.isFile() || TOOLS.has(path) || path.split('/').some(p => p.startsWith('.'))) continue;
  let body = readFileSync(full);
  if (path.endsWith('.html') && !body.includes(TAG)) {
    const html = body.toString(), at = html.lastIndexOf('</body>');
    body = Buffer.from(at < 0 ? html + TAG : html.slice(0, at) + TAG + '\n' + html.slice(at));
    writeFileSync(full, body);
  }
  files[path] = [sha(body), body.length];
  bytes += body.length;
}
const sorted = Object.fromEntries(Object.entries(files).sort(([a], [b]) => a < b ? -1 : 1));
const list = { version: sha(JSON.stringify(sorted)), bytes, files: sorted };
// 一覧ページ（sw.js がある）では、リンクしている自分のサイトを保存の対象として書き出す
if (readdirSync(dir).includes('sw.js'))
  list.sites = [...new Set([...readFileSync(join(dir, 'index.html'), 'utf8').matchAll(/href="https:\/\/sha264\.github\.io(\/[^/"]+\/)/g)].map(m => m[1]))];
writeFileSync(join(dir, 'offline.json'), JSON.stringify(list));
console.log(`offline.json: ${Object.keys(files).length}個 ${(bytes / 1e6).toFixed(1)}MB`, list.sites ?? '');
