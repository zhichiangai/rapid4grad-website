# 2026-12-18 網站速度驗收

基準版本 dc82f4b。正式站 www.rapid4grad.com，使用已登入的內建瀏覽器。逐項測量點擊指令送出到目標內容可見，記錄毫秒中位數、P90 與最慢一次。包含瀏覽器控制耗時。手機選單先展開再計時。不要用載入動畫代替目標內容。各項循環十次，初次與重複分開觀察。

- 課程庫 → 學習數據 → 影片版本 → 課程庫。等待同名標題及基本資料。批次新增面板只展開與收合。
- AI 工具箱 ↔ Meeting。等待口試模擬與 Meeting 標題。
- 我的研究 ↔ Meeting。等待 My Project 與安排會議按鈕。
- 不播放、異動或預載影片。管理員 Meeting 為範例，學生流程只在隔離環境模擬。
- 開發者工具的 Server-Timing 分別顯示 middleware 的 auth 和 role 毫秒數。比較相同登入與裝置條件，另記錄網路及載入錯誤。

網站使用東京單區，資料庫留在東京。React cache 僅在同一次伺服器渲染共用管理員驗證。限定導覽目標在停留 120 毫秒後交由 Next 預載，不把帳號資料寫入長期快取。課程版本和統計各自與清單並行，統計函式只開放 service_role。統計讀取失敗時沿用舊版分頁計算。保留 middleware 權限與停權檢查。

回復時可先切回 dc82f4b 對應的部署，舊版本不依賴新增函式。避免重播舊遷移。發布前執行 npm test、npm run lint、RAPID_TOOLS_PREVIEW=1 的 npm run qa:local。

## 2026-12-20 首次載入分段測試

已登入後直接開啟 /dashboard#entry-timing 或 /dashboard/meetings#entry-timing，底部顯示毫秒，沒有外送或儲存。auth 與 role 是入口依序呼叫 Supabase 的耗時。identity、balance 和 desk 是頁面伺服器階段的並行耗時，不能相加。connect 是送出請求時刻，ttfb 可能包含早期回應，html 為回應結束，ready 是診斷元件掛載，fcp 是首次內容繪製，jsEnd 是掛載前開始載入的 script 最後回應時間。這些時刻不能當成獨立工時。仍需以真實頁面操作驗收。入口改 Node.js，保留登入驗證、刷新、角色、停權與權限檢查。

後續取代上述 Node 中介層試驗。入口恢復原執行環境，僅 /dashboard 文件 GET 與 /dashboard/meetings GET 由中介層刷新 cookie（refresh），getSession 不作授權。頁面伺服器必須持續驗證 getUser 與有效角色，Meeting 的 RSC 請求亦必須執行 requireActiveUser。若變更這兩個路徑的伺服器守衛，需一併檢查 middleware。管理端及 POST 沿用完整雙層檢查。
