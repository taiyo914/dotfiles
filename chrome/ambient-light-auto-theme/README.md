## 使い方

[Ambient light for YouTube](https://github.com/WesselKroos/youtube-ambilight) と一緒に入れて使う。

Ambient light for YouTube は、動画の色の光をページの背景に広げる。動画が白っぽいと背景も白っぽくなり、ダークテーマの白い文字やアイコンが読めなくなる。

この拡張機能は、アンビエントライトが点いている間、0.5 秒ごとに動画の明るさを測る。動画が明るいときは YouTube をライトテーマにして文字とアイコンを黒くし、暗いときはダークテーマにして白くする。

あわせて、テーマと合わない色になってしまう文字（説明欄、関連動画の上のチップ、チャンネル登録ボタン）の色を、今のテーマの色に直す。

### 必要な設定

Ambient light for YouTube の設定の「General」→「Appearance (theme)」を「Default」にする。「Dark」や「Light」のままだと、この拡張機能が切り替えたテーマを Ambient light for YouTube が元に戻してしまう。

### 調整

明るさの基準は `content.js` の `TO_LIGHT_BRIGHTNESS` と `TO_DARK_BRIGHTNESS` で変えられる。
