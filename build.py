"""公開中の GitHub Pages サイトを集めて index.html を作る。"""
import html
import json
import os
import re
import time
import urllib.error
import urllib.request
from pathlib import Path
from urllib.parse import quote

OWNER = "sha264"
BASE = f"https://{OWNER}.github.io/"
ROOT = Path(__file__).resolve().parent

PAGE = """<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<title>sha264 のサイト</title>
<style>
:root { color-scheme: light dark; --bg: #fff; --fg: #222; --sub: #666; --line: #bbb; --hover: #f2f2f2; }
@media (prefers-color-scheme: dark) { :root { --bg: #181818; --fg: #eee; --sub: #aaa; --line: #555; --hover: #282828; } }
* { box-sizing: border-box; }
body { margin: 0; background: var(--bg); color: var(--fg); font-family: "Noto Sans JP", "Hiragino Sans", "Yu Gothic", sans-serif; line-height: 1.6; overflow-wrap: anywhere; }
main { max-width: 480px; margin: 0 auto; padding: 48px 20px; }
h1 { margin: 0 0 24px; font-size: 1.6rem; }
ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 24px; }
ul ul { margin-top: 8px; gap: 8px; grid-template-columns: repeat(auto-fit, minmax(120px, 1fr)); }
a { display: block; padding: 16px 20px; border: 1px solid var(--line); border-radius: 8px; color: inherit; text-decoration: none; }
ul ul a { padding: 10px 20px; }
a span { display: block; color: var(--sub); font-size: 0.875rem; }
a:hover { background: var(--hover); }
a:focus-visible { outline: 2px solid currentColor; outline-offset: 2px; }
</style>
</head>
<body>
<main>
<h1>sha264 のサイト</h1>
<ul>
%s
</ul>
</main>
</body>
</html>
"""


def fetch(url, headers=None):
    """200 なら本文、404 なら None を返す。それ以外の失敗は再試行し、直らなければ止める。"""
    request = urllib.request.Request(url, headers={"User-Agent": "site-list", **(headers or {})})
    for attempt in range(4):
        try:
            with urllib.request.urlopen(request, timeout=30) as response:
                return response.read().decode("utf-8", "replace")
        except urllib.error.HTTPError as error:
            if error.code == 404:
                return None
            if attempt == 3:
                raise
        except OSError:
            if attempt == 3:
                raise
        time.sleep(5 * 2**attempt)


def public_pages_repos():
    headers = {"Accept": "application/vnd.github+json"}
    if token := os.environ.get("GITHUB_TOKEN"):
        headers["Authorization"] = f"Bearer {token}"
    repos, page = [], 1
    while True:
        url = f"https://api.github.com/users/{OWNER}/repos?type=owner&per_page=100&page={page}"
        body = fetch(url, headers)
        if body is None:
            raise SystemExit("リポジトリの一覧を取得できません")
        batch = json.loads(body)
        repos += batch
        if len(batch) < 100:
            break
        page += 1
    return [
        r for r in repos
        if not r["private"] and r["has_pages"] and r["name"].lower() != f"{OWNER}.github.io"
    ]


def link(url, label, description=""):
    sub = f"<span>{html.escape(description)}</span>" if description else ""
    return f'<a href="{html.escape(url)}">{html.escape(label)}{sub}</a>'


def render(repo, config):
    url = BASE + quote(repo["name"]) + "/"
    body = fetch(url)
    if body is None:
        return None
    match = re.search(r"<title[^>]*>(.*?)</title>", body, re.I | re.S)
    title = " ".join(html.unescape(match[1]).split()) if match else ""
    item = link(url, title or repo["name"], config.get("description") or repo["description"] or "")
    links = [f"<li>{link(url + quote(x['path']), x['label'])}</li>" for x in config.get("links", [])]
    if links:
        item += "\n<ul>\n" + "\n".join(links) + "\n</ul>\n"
    return f"<li>{item}</li>"


def main():
    config = json.loads((ROOT / "sites.json").read_text(encoding="utf-8"))
    sites = config["sites"]
    order = list(sites)
    repos = [r for r in public_pages_repos() if config["show_unlisted"] or r["name"] in sites]
    repos.sort(key=lambda r: (order.index(r["name"]) if r["name"] in sites else len(order), r["name"].lower()))
    items = [item for r in repos if (item := render(r, sites.get(r["name"], {})))]
    (ROOT / "index.html").write_text(PAGE.replace("%s", "\n".join(items)), encoding="utf-8")


if __name__ == "__main__":
    main()
