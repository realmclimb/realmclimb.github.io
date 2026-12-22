# 艾柏水門 A／B 擺放審查

**建議以 B 作為下一輪底稿，單墩仍待核可。** A 的分水尖突出較多，兩座墩在正面顯得厚重。B 把座台交疊，正面開口較寬，側面仍看得到拱腳與承托石。兩岸仍是現有牆身，未補造閘塔。這是本機試擺，沒有更動正式場景或開放通航。

機位 | A 加長、埋深 | B 拱座交疊
---|---|---
遠眺 · 中 | [![mid-wg-A-wide](mid-wg-A-wide.jpg)](mid-wg-A-wide.jpg) | [![mid-wg-B-wide](mid-wg-B-wide.jpg)](mid-wg-B-wide.jpg)
遠眺 · 極致 | [![extreme-wg-A-wide](extreme-wg-A-wide.jpg)](extreme-wg-A-wide.jpg) | [![extreme-wg-B-wide](extreme-wg-B-wide.jpg)](extreme-wg-B-wide.jpg)
西岸 · 中 | [![mid-wg-A-west](mid-wg-A-west.jpg)](mid-wg-A-west.jpg) | [![mid-wg-B-west](mid-wg-B-west.jpg)](mid-wg-B-west.jpg)
西岸 · 極致 | [![extreme-wg-A-west](extreme-wg-A-west.jpg)](extreme-wg-A-west.jpg) | [![extreme-wg-B-west](extreme-wg-B-west.jpg)](extreme-wg-B-west.jpg)
東岸 · 中 | [![mid-wg-A-east](mid-wg-A-east.jpg)](mid-wg-A-east.jpg) | [![mid-wg-B-east](mid-wg-B-east.jpg)](mid-wg-B-east.jpg)
東岸 · 極致 | [![extreme-wg-A-east](extreme-wg-A-east.jpg)](extreme-wg-A-east.jpg) | [![extreme-wg-B-east](extreme-wg-B-east.jpg)](extreme-wg-B-east.jpg)
橋面 · 中 | [![mid-wg-A-road](mid-wg-A-road.jpg)](mid-wg-A-road.jpg) | [![mid-wg-B-road](mid-wg-B-road.jpg)](mid-wg-B-road.jpg)
橋面 · 極致 | [![extreme-wg-A-road](extreme-wg-A-road.jpg)](extreme-wg-A-road.jpg) | [![extreme-wg-B-road](extreme-wg-B-road.jpg)](extreme-wg-B-road.jpg)

## 尺寸與限制

- 場景沿用 SC1 實測橋面 12.071 m、兩側木坡與原石台材質。測試頁移除中央實牆，向內補齊舊牆縫，各嵌一座端墩。三拱中心 X=640.65、652、663.35，Y=592。兩方案保持相同鏡頭、晴天 12:00。
- A 中墩長約 13.84 m，底高 −4.20 m。B 中墩長約 11.00 m，底高 −3.05 m。河床約 −2.4 m。拱腳約 5.97 m，墩冠約 6.25 m。四處中墩承托面，每處取 96 點上下射線，兩案皆 384/384 接觸。
- [三潮位射線](clearance.json) 在各孔中線左右各 1.5 m、前後各 5 m，每 25 cm 取樣。高潮三孔最小淨高 A 為 8.10 m，B 為 8.19 m。低潮水深最小 1.94 m。這是拱下局部截面，沒有指定船體，沒有實船通航結論。
- **航線限制**　第六盞燈柱仍在 (652,600)，距橋心 8 m。中央孔直航會遇到它，建議先選側孔。未移動任務物件。測試沒有新增船舶碰撞、欄杆碰撞或 AI 通行設定。
- 重拍可在 repo 根目錄執行 `AUDIT_MESA=1 flock /tmp/rc_browser.lock python3 map/dev/test/watergate/capture.py`。模型只在 dev/test，部署會排除。
