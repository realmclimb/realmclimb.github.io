# v0.19.2 第一輪｜a7deb216a

[取樣範圍與欄位定義](readme.txt) · [逐盒摘要](boxes.csv) · [水門](gate.png) · [各點位](sites.png) · [潮線](tide.png) · [瀑布](water.jpg) · [倒影](mirror.jpg)

在有此提交歷史的完整倉庫根目錄執行 `bash map/dev/test/map/v0192_review/replay.sh`。腳本將指定版本匯出至新暫存目錄，輸出位置見首行。原始逐點表用 gzip 封存，重跑輸出為未壓縮 CSV。前後兩次執行比對了九張表與五張圖；不同字型或 WebGL 驅動可能造成圖像差異。

環境使用 Linux、Bash、git、g++、Node.js、npm、three@0.128.0、Playwright、/usr/bin/chromium、Noto Sans CJK、Python 3、NumPy、SciPy、Shapely 2、Matplotlib、Pillow。使用離線場景，未載入角色動畫與非必要特效。只供第一輪重現，未覆蓋後續修正。
