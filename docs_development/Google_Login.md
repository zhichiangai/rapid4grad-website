# 學生登入切換

公開入口 /login 與 /signup 使用 Google。管理員沿用 /admin-login。內部測試入口 /internal-login 不在公開導覽顯示，僅允許經核准的學生身分及信箱，同時要求帳號啟用。

2026-12-20 正式庫以 google_login_with_verified_single_tester 一次套用 20261220090000_google_login.sql 和 supabase/operations/google_login_activation.sql。已套用的環境勿重跑。空白環境不開放密碼例外。測試名單由 rapid_auth.password_testers 管理，不採用使用者可改寫的資料。

Supabase Auth Hooks 需將 Before User Created 指向 public.rapid_google_signup，Custom Access Token 指向 public.rapid_login_policy。Google 是唯一啟用的外部 OAuth 供應商。新增其他供應商前必須重審策略。已簽發的舊權杖到期後依新規則續期。若管理員受阻，先在 Dashboard 停用新掛鉤並檢查 Auth logs，不刪除使用者或重設密碼。上版前正式部署為 2a97df0。
