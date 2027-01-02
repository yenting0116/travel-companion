# Travel Companion

多旅行行程規劃、記帳與彈性分帳、購物／行李／待辦協作。GitHub Pages + Google Apps Script + Google Sheets. 旅行的完整資料透過密鑰驗證後由 API 取得；選擇旅行後，手機或桌機使用相同 Trip ID 與獨立密鑰同步。公開網站只含介面與程式，私人資料不提交 GitHub。

## 開發與部署
```sh
python3 -m http.server 8080 --directory public
node tests/ledger.test.cjs
node tests/backend.test.cjs
```
網頁入口為 `/#/trip/tokyo-fukushima-2027`；主頁可新增／加入其他 Trip ID。首次使用必須有網路並通過密鑰驗證；驗證後本機快取可離線使用。新旅行由管理者初始化。同一 Trip ID 的不同裝置輸入相同旅行密鑰後，讀取同一份雲端資料。
在 GitHub 建立 repository `travel-companion`，將整個專案置於 main，設定 Settings → Pages → GitHub Actions。工作流程只發布 public/。不要把密鑰或私人 Sheet ID 寫在 repo。GitHub Pages 公開，旅行資料不再隨前端發布。過去版本已公開的資料仍可存在 Git 歷史、外部快取。

## 方案 C：一份私人記帳總表 + 每趟旅行獨立分享表
1. Google Drive 建立一份 **私人** Google Sheet（例如 Travel Companion｜旅遊記帳總表），不分享給旅伴。
2. 擴充功能 → Apps Script，貼上 `apps-script/Code.gs` ，選擇性貼 appsscript.json。執行 `setup()` 並授權。只使用專用 master 試算表。
3. 在專案設定 → Script Properties 設定：
   - NEW_TRIP_ID：tokyo-fukushima-2027
   - NEW_TRIP_KEY：自產至少 24 字元的高強度隨機字串，例如 `openssl rand -hex 24`（勿傳到聊天或 GitHub）。
   - 其他旅行可另外設定 NEW_TRIP_TITLE、NEW_TRIP_START、NEW_TRIP_END、NEW_TRIP_COUNTRY、NEW_TRIP_TIMEZONE、NEW_TRIP_CURRENCIES（逗號分隔 ISO 幣別）。所有新旅行皆從空白行程開始。既有東京福島資料保留於原雲端試算表。
4. 執行 `provisionTrip()`；只會建立新旅行，若已存在則拒絕。自動建立獨立旅程 Sheet、私人 master 的旅行 Tab、初始行程與投影；讀執行紀錄取得 **旅行分享表網址**。密鑰使用 SHA-256 摘要保留於 Script Properties，原 NEW_TRIP_KEY 自動刪除。妥善保存原始密鑰。未來重複步驟 3–4 即可新增旅行。
5. Deploy → New deployment → Web app；Execute as 自己、Who has access 選 Anyone（含未登入者）。複製正式 /exec URL，管理者將它設定於 public/v2.js 的 DEFAULT_API_URL（只需設定一次；網址不是密鑰）。公開端點不代表資料公開：POST 必須同時驗證 Trip ID + 密鑰。若組織政策禁止匿名 Web App，須使用允許此功能的私人 Google 帳號。
6. 網頁進入對應旅行 → 驗證畫面，只需輸入旅行密鑰（API 網址已內建）。分享該旅行網址，密鑰應分開安全提供。連線完成後顯示本次旅行 Sheet（Google 分享權限仍由你管理）。
7. 如要分享 Google Sheet 給旅伴，只分享該趟的獨立 Sheet，給 Viewer 權限；不要分享 master，不要直接編輯投影或操作記錄。不同旅行可分開授權。
8. 驗收：A 裝置新增消費、B 裝置同 Trip ID 同 key 同步；查看 master 對應 Tab 與旅行 Expenses、Settlement 一致。另一 Trip ID 密鑰不能讀取前者，另一份 Sheet 不應看到前者紀錄。離線新增後重連重試不重複。移除測試資料後才正式使用。

## 記帳
- 先設定幣別及旅伴，再記帳。JPY/TWD/KRW 等以整數計算；USD/EUR 等以兩位小數、BHD/KWD 等以三位小數為預設。前端與後端使用整數最小單位，試算表及 CSV 以主要幣別單位顯示。無匯率計算。
- 預設平分，尾數分給最後一人。由前往後修改，差額先調整下一位，若不足扣除則順延。最後一位唯讀。可指定共同或個人分帳、付款人、類別、付款方式、備註；可編輯刪除。各幣別獨立結算。
- 成員可改名、新增，刪除未參與記帳的旅伴或停用已有歷史帳目的旅伴，均可恢復。停用狀態跨裝置同步，舊帳與歷史成員 ID 保留（Google Sheets Members/Settlement 投影仍保留歷史成員）；付款人可以不參與分攤。沒有負數退款、多付款人、轉帳完成狀態；可拆分多筆消費。
- 欄位、分享結算表、CSV 皆不轉換匯率。

## 資料與權限
- master 的 `_ExpenseOps` 是私人、append-only 的記帳權威日誌；每趟旅行 ID Tab 是讀取投影。`Overview` 按旅行及幣別加總。
- 獨立旅程 Sheet 的 `_TripOps` 是非記帳資料權威日誌；Config、Members、Itinerary、Transport、Accommodation、Shopping、Packing、Todos、Expenses、Settlement 為可讀投影。每次 API 寫入後重建；如投影中途失敗，前端保留操作並重試。雙 Sheet 寫入非資料庫 ACID 交易，但操作 UUID 與鎖防止重試重複；請勿手改任何日誌。
- Trip ID + key 驗證，不共享其他旅程的 API 資料。持有該旅程密鑰者可讀寫整個當次旅程；無個別角色或帳號。Google Sheet Viewer 存取整個獨立檔案，不能限制 Tab。
- 同一筆資料多人修改採伺服器最後接收為準；同一趟旅行的不同紀錄互不覆蓋。30 秒前景輪詢不是即時推播；回到前景、進入記帳及結算前會立即同步。結算若失敗，標示為僅本機紀錄。
- 已驗證裝置保存密鑰、離線紀錄及行程快取（未加密，非 DRM）；遺失裝置需變更密鑰。解除連線會清除該旅行本機資料（含未送出的操作），先同步或匯出。
- 新旅行在資訊頁可新增／更新每日行程、追加購物／行李／準備項目及交通住宿備忘；原始 A/B 行程保留於雲端計畫資料。不要直接編輯 Sheet 投影。首次載入後可離線使用；外部連結需網路。
- 已驗證正式部署、API 同步、雙幣別記帳及 Sheets 投影；不同實體裝置並行操作仍待實機驗收。
