# LEGAS 贈与110万円 ネオン版

元動画 `LEGAS_zouyo_110man_v2.mp4` と同じ構成・文言・タイミング（43.5秒・1080×1920）で、
`movie/scene.html` のネオン調に作り直したもの。

- `index.html` … 映像本体（Canvas）。ローカルサーバで開くとループ再生
- `fx-city.js` … `movie/scene.html` から抽出した未来都市シーン
- `mascot.png` / `logo_white.png` … 元動画から切り抜いた素材
- `fonts/` … Noto Sans JP（Regular / Bold / Black）。容量が大きいためリポジトリ外。
  `npm pack @expo-google-fonts/noto-sans-jp` の TTF をここに置く

再生：`python3 -m http.server` → `http://localhost:8000/index.html`
書き出し：`?capture` を付けて開き、`render(t)` を 1/30 秒ごとに呼んでスクリーンショット → ffmpeg
