# sha264.github.io

https://sha264.github.io/ で公開しているサイトの一覧です。

`index.html` は `build.py` が作るので、直接は編集しません。毎日1回、GitHub Actions が公開リポジトリのうち GitHub Pages が有効で実際に開けるものを集めて更新します。

`sites.json` で変えられること:

- `description`: 一行説明（なければリポジトリの説明を使う）
- `links`: サイト内のページへの直接リンク
- 並び順: 書いた順。書いていないサイトはその後に名前順で並ぶ
- `show_unlisted`: `false` にすると、書いたサイトだけを載せる

すぐ更新したいときは、Actions の「一覧を更新」を手動で実行します。
