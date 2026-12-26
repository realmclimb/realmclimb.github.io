# 創角：換素材、名字檢查

## 增加或更換髮型、眼型、眉型、鼻嘴、記號、鬍子、眼妝
介面沒有寫死任何款式，清單只有一份，在 `cc/cc.js`：
- 髮型 `HAIRS`：`[編號, 名稱]`，男女分開。模型放 `cc/h/h編號.json／.bin`，貼圖照現有格式。
- 五官 `FACE`：`m`（男生專屬）、`f`（女生專屬）、`both`（共用），`[編號, 名稱]`。圖放 `cc/face.json`；`n` 是總張數，要一起加。

選一款要連動別的部位時（例如某個眼型配好眉、鼻、嘴），寫在 `cc/cc.js` 的 `LINK`：`eye:{21:{brow:21,nose:9,mouth:9}}`。介面會一起套上，按一次復原全部回去；玩家之後還是可以各自再改。

改完依序跑（在儲存庫根目錄）：
1. `python3 map/dev/test/mp/avatar_parts.py`：別的玩家身上用的那一份。沒跑的話 `mp/avatar_look.test.mjs` 會不過。
2. `python3 map/dev/creator/cards.py`：重拍圖卡（可以只拍一種，例如 `cards.py eye`）。還沒拍的款式先顯示斜紋底和名稱，不會壞。
3. `python3 map/dev/build/stamp.py`。

存檔存的是編號，不是第幾個，所以清單可以任意排序、插入。編號用過就不要給別的款式。下架的款式會換成清單第一款。
預設臉在 `dev/game/creator_ui.mjs` 的 `PRESETS`。滑桿範圍在同一檔的 `SLIDERS`。

## 名字檢查（資料庫，還沒安裝在正式環境）
- `install.sql` 裝、`rollback.sql` 拆。要先有 `auth.users.is_anonymous`（Supabase 內建）。
- `name_check(p_name, p_more)`：只查，回 `free`、`taken`（附 `p_more` 裡還能用的）、`reserved`、`bad`。
- `name_claim(p_name, p_more)`：登記。一個帳號一個名字，改登記別的就讓出原本的。創角按下建立時登記，每次開頁再登記一次；當天登記過就不寫資料庫。
- 全形半形、大小寫、「・」視為同一個名字。訪客 60 天沒開遊戲就讓出，綁定帳號的不讓。
- 沒安裝、沒連上、逾時：前端一律放行，不擋人創角。下次開頁會補登記；那時名字已經是別人的，就會有兩個人同名。
- 規則和 `dev/game/name_rules.mjs` 是同一套，兩邊要一起改。測試：`node map/dev/creator/postgres.test.mjs`（需要 embedded-postgres，不能用 root 跑）。
