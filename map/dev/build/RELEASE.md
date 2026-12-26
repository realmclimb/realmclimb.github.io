# v0.19.2 發布

目前 Cloudflare Pages 的組站步驟直接複製 map/。正式發布前，先在完整發布樹（含配樂）完成打包、注入及版本文字調整，再從倉庫根目錄執行下列命令。將 index.html、version.json 和本次變更一起提交，讓直接複製的網站也有發布章。

```sh
set -e
python3 map/dev/build/stamp.py
python3 map/dev/build/release.py
python3 map/dev/build/stamp.py --check
```

部署端在 .github/workflows/cloudflare-pages.yml 的「組網站」步驟中，於 _site 組好後、上傳前加入以下命令。預覽站若要開啟提醒也用相同流程。這兩行須在 set -e 下執行，不能忽略失敗。

```sh
python3 map/dev/build/release.py _site
python3 map/dev/build/release.py _site --check
```

最終檢查會拒絕 dev、缺檔、缺少發布時間或頁面與版本檔不符。檢查後不可再修改 _site/index.html。重跑相同內容保留原章，舊版回滾沿用原本整對檔案。時間為 UTC Unix 毫秒，由校時的發布機產生。舊分頁缺少時間時不推測先後。
