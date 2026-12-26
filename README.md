# sha264.github.io

https://sha264.github.io/ で公開している「ビジュアル図鑑」（サイトの一覧）です。ホイールやピンチで拡大縮小、ドラッグで移動、余白のダブルクリックで元に戻ります。

サイトが増えたら `index.html` の `<ul>` に1行足します。位置と線は自動で決まります。

```html
<li><svg aria-hidden="true"><use href="#w"/></svg><span><a href="URL">名前</a></span></li>
```

サイトの下にページを並べるときは、ソシオニクスの `<li class="b">` をまねます。階層はそこまで、1つの枝の子は12個までです。
