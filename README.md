# sha264.github.io

https://sha264.github.io/ で公開している「sha264のサイト」（サイトの一覧）です。ホイールやピンチで拡大縮小、ドラッグで移動、右上のホームボタンか余白のダブルクリックで全体の表示に戻ります。

サイト名は「sha264のサイト」（`<title>` と `manifest.webmanifest`）、木の根に出す名前は「可視化ツール」（`<main>` の最初の `<span>`）で、別のものです。

サイトが増えたら `index.html` の `<ul>` に1行足します。位置と線は自動で決まります。

```html
<li><svg aria-hidden="true"><use href="#w"/></svg><span><a href="URL">名前</a></span></li>
```

地図のサイトは「マップ」の `<ul>` に足します。新しく親を作って子を並べるときは、「マップ」の `<li class="b">` をまねます。1つの枝の子は12個までです。

「学習」のように、子の下にさらに枝があって上下の大きさが違う枝は、`style` の `--c`（親の位置）と `--s`（線の先）でずれを合わせます。中身を変えたら、線がつながるように直します。

ホーム画面に追加すると、アプリとして開けます（`manifest.webmanifest`）。アイコンの元は `icons/icon.svg` です。変えたら `icons/build.sh` で PNG と `favicon.ico` を作り直します。
