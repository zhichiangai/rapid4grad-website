# 備份與日期還原

## 目前狀態

控制台在 /admin/system。本機測試使用獨立的 PGlite 快照，資料不會上傳。正式版只接受 active admin，伺服器以 GitHub Actions 最近 100 筆 main 執行紀錄列出可選版本。日期依排程啟動時間轉為台北時間，實際快照以 pg_dump 開始讀取時為準。同日可選多筆中的一筆。顯示成功不保證遠端檔案仍存在，還原時重新下載並檢查。超過 30 小時未備份顯示警示。

## 雲端啟用順序

1. 在 GitHub 設定 rapid-backups environment，限制只有受保護的 main 部署。先審核工作流程與 scripts/recovery。不得將以下值貼進聊天、程式碼、文件或截圖。工作流程使用 Ubuntu、Node 20 以上、PostgreSQL 17 客戶端和 Docker。GitHub 託管執行器會在記憶體處理未加密資料，確認資料處理範圍後才啟用。
2. 由備份專用 Google 帳號建立 OAuth 用戶端，啟用 Drive API，使用離線授權及 drive.file 範圍。以同一 OAuth 應用建立私人備份資料夾，或經 Picker 授予該資料夾權限。不可用公開連結或共用團隊目錄。避免長期使用測試模式的短效授權。於上述 environment 設定 DRIVE_FOLDER_ID、DRIVE_CLIENT_ID、DRIVE_CLIENT_SECRET、DRIVE_REFRESH_TOKEN。
3. BACKUP_DB_URL 使用 rapid4grad-v2 官方連線頁的 PostgreSQL 直連或 Session pooler，使用 5432、postgres 資料庫與 URL 編碼密碼。PG_CA_PEM 設為可驗證該主機的完整信任鏈 PEM。BACKUP_KEY 為密碼管理器產生的 32 個隨機位元組，Base64 編碼。另保留離線復原副本，保留舊金鑰直到對應版本全部到期。沒有金鑰無法復原。
4. 合併工作流程到 main 後，先手動執行一次，source 留空。確認 Google Drive 有加密檔及執行成功紀錄，再輸入該次 run ID 驗證隔離還原。台北每天 03:00 預定執行，可能延遲。檔名包含專案代號與 run ID。若執行失敗且檔案已存在，重跑只驗證同一份檔案。需要新快照時建立新工作。密文下載上限 540 MB，匯出上限 512 MiB，接近時改用串流分段。
5. Vercel Production 設 BACKUP_ACTIONS_TOKEN，僅授予此 repo Actions 讀寫權，由網站伺服器使用，不能給 NEXT_PUBLIC。確認 RAPID_ENV=production。管理員重新整理可查看結果。預覽站刻意不開放正式操作。此流程不需管理員在瀏覽器輸入資料庫密碼。
6. 另將 scripts/recovery/Monitor.gs 放進備份帳號的獨立 Apps Script，設定指令碼屬性 FOLDER_ID 和 ALERT_TO。確認收件者後執行 installRapidMonitor 一次授權。台北 07 時檢查檔案新鮮度，異常才寄信。上傳時使用 .pending 暫名。工作流程回下載、解密並檢查封存目錄後才更名，寫入包含檔案 ID 與大小的驗證標記。監控核對台北當日檔案時間、標記及大小。這項檢查不能識別後續等長內容竄改，還原時會再驗證密文。未啟用自動刪除，定期檢查容量。未驗證備份與金鑰前不要清理歷史版本。

## 還原範圍

選日期 → 勾選時刻與編號 → 輸入日期與編號 → 確認隔離還原 → 檢視執行紀錄。只接受成功的備份工作。使用 AES-256-GCM 驗證檔名、金鑰和密文，解密後在無外部網路的臨時 PostgreSQL 17 容器還原 public、auth、storage，略過擁有者及授權。檢查四張核心表能讀取，隨後移除副本。可能因 Supabase 特有擴充或角色而失敗，須依相容環境重驗，不得據此認定能直接覆蓋正式庫。備份為單一資料庫邏輯匯出，不含叢集角色、Storage 檔案本體、影片、環境變數及第三方服務。

## 正式復原

網站按鈕不會回寫正式庫。真正切換前先停止寫入、重新備份現況、確認選定時間之後的差異，將結果匯入獨立且相容的 Supabase 目標，確認登入、資料量、政策、會員權限、課程、付款及檔案一致。負責人核對損失範圍並確認後才切換服務，保留原始資料庫作為回復點。不可直接在正式庫執行清空或覆蓋。
