# 橋底貼圖

1. `stone_seg.py`：把橋頭石台定稿圖的正面拉正，分出每一塊石頭。
2. `stone_atlas.py`：由石塊輪廓做出顏色、法線與起伏，輸出 `dev/render/bridge_stone.webp`、`bridge_stone_n.webp`、`bridge_stone.bin`。
3. `quilt.py`、`rope.py`：把木頭表面圖拼成可接續的木紋、畫出繩索。
4. `timber_atlas.py`：合成 `bridge_timber.webp`、`bridge_timber_n.webp`。

路徑寫在各檔開頭，重做前先改成自己的工作資料夾。
