# RAPID 網站本機驗收版

2026-12-16，分支 `feature/rapid-simple`，起點 `566f662`。網站優先，下一階段才製作 V2 教材，最後製作 YouTube 長片。

## 本機試用

在 G:\RAPID4grad\rapid4grad-website 執行 `npm.cmd run preview:local`。等待 Next 顯示 Ready。限本機回環位址，必須使用沒有 .env 密鑰檔案的工作目錄。不要在此模式輸入真實帳密、研究資料或私人錄音。不要在另一個終端同時重新建置。

1. 開啟 [首頁](http://127.0.0.1:34992/)，看課程介紹與訪客權限。
2. 開啟 [測試學生](http://127.0.0.1:54992/preview)，直接進入工作台。模擬登入一小時後可重開此連結。測試程序結束會清除範例資料。
3. 首頁可直接複製指令。研究背景移至帳號下選填。AI 工具箱可搜尋、收藏、自訂、帶入專案及教授偏好。瀏覽器只保存工具編號、平台與複製次數，不保存自訂文字。共用瀏覽器可能看到同一份偏好。
4. 在我的研究只填名稱即可建立專案。新增待辦、Meeting、研究紀錄後，試用複製背景與每週報告草稿。七天範圍按紀錄建立時間計算，未完成待辦另列。摘要只取有紀錄的資料。
5. 會議以台北時間安排，Google 日曆連結提供一小時的單次、每週或隔週事件，需另行確認，沒有雙向同步。逐字稿可在瀏覽器匯出 Word。
6. 研究指南 /guide 只留文章位置，舊教材移至 /guide/resources。24 篇文章未撰寫。投稿及舊進度頁保留路由，無主選單入口。

這是單一免費學生的本機展示。只模擬上述路徑需要的 Supabase Auth 與 REST 回應，對應的新資料庫程序使用 PGlite 執行實際遷移。未支援的舊頁資料可能顯示空白。未連接雲端、檔案儲存、金流、課程影片、模型與郵件。正式登入、註冊、購課和上傳功能不可用此展示判定。

## 可重現驗證

- `npm.cmd test` 跑合約、PDF、付款、點數、專案名額、跨帳號隔離、投稿、提醒及畢業測試。
- `npm.cmd run lint` 執行 ESLint。
- `npm.cmd run qa:local` 重新建置並由 Playwright 執行 Chrome。使用 375 與 1440 像素，模擬 LINE 的瀏覽器識別字。尚未在實體 LINE、Instagram、Threads App 測試。
- `supabase/migrations/20261216000100` 至 `20261216000600` 依序加入個人錢包、審查、研究工作台、提醒、Meeting 額度與課程候補。僅在記憶體資料庫測試。沒有套用至遠端。

## 五項交付與界線

1. 原有綠界單次付款未實作建立表單及回呼驗簽。現在由訂單 RPC 建立待付款單，取得測試表單，儲存商店訂單號。回呼檢查簽章、商店、金額與重送，開通無到期日的 course_full。同步依 products.metadata.audit_credits 建立個人額度。Mux 沿用原有權限判斷。測試用 10 元和贈點是隔離樣本，沒有對外定價。
2. 防電審查僅限已購課且有額度的學生。PDF 先在伺服器解析，亦可貼文字。結果成功保存才結算，失敗與中止釋回，逾時保留三分鐘後失效。隔離測試涵蓋資料庫結算、釋回與逾期，不包含外部模型故障演練。
3. 教授端程式和資料保留，學生保留教授偏好。免費與購課者分別有 1 和 10 個進行中專案。錄音 25 MB 內，以私人簽名上傳，先轉錄再確認。處理後嘗試清除音檔，定時工作重試清除超過三小時仍有路徑的記錄。TXT 與 DOCX 在本機取正文，僅傳文字。確認選取後才在同一筆交易更新 Meeting 與待辦。
4. 四個快速指令在瀏覽器組合，進階選項收折。訪客導向登入，API 同步檢查帳號。
5. 首頁、課程和工作台分流。公開候補不收費，買斷保障至少五年。門診暫不推出。

## 外部串接準備

- 綠界僅允許測試。獨立開發環境需同時設定 RAPID_ENV=local、COURSE_CHECKOUT_MODE=sandbox、PAYMENT_PROVIDER=ecpay、ECPAY_ENVIRONMENT=stage、ECPAY_STAGE_MERCHANT_ID、ECPAY_STAGE_HASH_KEY、ECPAY_STAGE_HASH_IV 與可回呼的 HTTPS COURSE_STAGE_ORIGIN。需在隔離資料庫設測試價格。禁止使用正式專案。正式建置封鎖結帳，未向綠界發送請求。
- Meeting 月額度分別使用 MEETING_FREE_MINUTES、MEETING_PAID_MINUTES、MEETING_FREE_ANALYSIS、MEETING_PAID_ANALYSIS，購課額度須較高。尚未定額時不啟動計費功能。轉錄及分析需 GROQ_API_KEY。
- 研究提醒每日台北時間 08:00 檢查隔日事項。CRON_SECRET 保護入口，預設不寄。實寄需額外啟用 STUDY_REMINDERS=enabled 並設定 STUDY_REMINDER_FROM 與 RESEND_API_KEY。寄出前重新查詢同意及畢業狀態。
- 所有憑證只放在授權環境。正式價、早鳥價、AI 贈點與加購均為 ???。部署、寄信、金流、正式資料異動均未執行。
