import { createAdminClient } from "@/lib/supabase/server";
import Link from "next/link";
import { AdminConfirmAction } from "@/components/admin/AdminConfirmAction";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { AdminStatusBadge } from "@/components/admin/AdminStatusBadge";
import { requireAdminContext } from "@/lib/admin/authorization";
import { updateUserAccountStatus } from "../../actions";

type Profile = {
  id: string;
  email: string;
  full_name: string | null;
  degree: string | null;
  department: string | null;
  research_area: string | null;
  role: "student" | "professor" | "admin";
  account_status: "active" | "suspended";
  created_at: string;
};
type Entitlement = {
  id: string;
  entitlement_type: string;
  status: string;
  granted_at: string;
  products: { name: string; slug: string } | null;
};
type Order = {
  id: string;
  amount: number;
  currency: string;
  status: string;
  provider: string;
  created_at: string;
};

export default async function AdminUserDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const { admin } = await requireAdminContext(`/admin/users/${id}`);
  const { data: profile, error: profileError } = await admin
    .from("profiles")
    .select(
      "id,email,full_name,degree,department,research_area,role,account_status,created_at",
    )
    .eq("id", id)
    .maybeSingle<Profile>();
  if (profileError || !profile)
    return (
      <section>
        <AdminPageHeader
          eyebrow="Users & Access"
          title="找不到帳號"
          description="此帳號不存在或目前無法讀取。"
        />
        <Link href="/admin/users" className="text-sm text-cyan-200">
          返回帳號清單
        </Link>
      </section>
    );
  if (profile.role === "professor")
    return <Link href="/admin/users">此舊版角色已停用，回會員管理</Link>;
  const [entitlementsResult, ordersResult, wallet] = await Promise.all([
    admin
      .from("entitlements")
      .select("id,entitlement_type,status,granted_at,products(name,slug)")
      .eq("user_id", id)
      .order("granted_at", { ascending: false })
      .limit(10)
      .returns<Entitlement[]>(),
    admin
      .from("orders")
      .select("id,amount,currency,status,provider,created_at")
      .eq("user_id", id)
      .order("created_at", { ascending: false })
      .limit(5)
      .returns<Order[]>(),
    createAdminClient()
      .from("student_audit_wallets")
      .select("available,allowance")
      .eq("user_id", id),
  ]);
  return (
    <section className="space-y-6">
      <AdminPageHeader
        eyebrow="MEMBERS"
        title={profile.full_name || profile.email}
        actions={<Link href="/admin/users">回會員管理</Link>}
      />
      <p>
        {profile.email} · <AdminStatusBadge status={profile.account_status} />
      </p>
      <h2>課程權限</h2>
      {entitlementsResult.data?.map((e) => (
        <p key={e.id}>
          {e.products?.name} · {e.status}
        </p>
      ))}
      <Link className="text-cyan-200" href="/admin/entitlements">
        管理課程權限 →
      </Link>
      <h2>個人審查點數</h2>
      {wallet.data?.length ? (
        wallet.data.map((w, i) => (
          <p key={i}>
            {w.available ?? "未設定"} / {w.allowance ?? "未設定"}
          </p>
        ))
      ) : (
        <p>{wallet.error ? "讀取失敗" : "尚無資料"}</p>
      )}
      <h2>近期訂單</h2>
      {ordersResult.data?.map((o) => (
        <p key={o.id}>
          {o.currency} {o.amount} · {o.status}
        </p>
      ))}
      {profile.role !== "admin" && (
        <section>
          <form
            action={updateUserAccountStatus}
            className="rounded-xl border border-white/10 bg-slate-950/40 p-4"
          >
            <input type="hidden" name="userId" value={profile.id} />
            <label className="block text-sm text-slate-300">
              帳號狀態
              <select
                name="accountStatus"
                defaultValue={profile.account_status}
                className="mt-2 w-full rounded-lg border border-white/10 bg-slate-950 px-3 py-2 text-sm text-white"
              >
                <option value="active">active</option>
                <option value="suspended">suspended</option>
              </select>
            </label>
            <div className="mt-3">
              <AdminConfirmAction
                confirmationToken="CONFIRM_ACCOUNT_STATUS"
                buttonLabel={
                  profile.account_status === "active" ? "停用帳號" : "恢復帳號"
                }
                dialogTitle="確認變更帳號狀態？"
                dialogDescription="停用會阻止需要 active profile 的功能，但不刪除帳號或歷史資料。"
                reasonPlaceholder="例如：客服完成身分核對"
                tone={
                  profile.account_status === "active" ? "danger" : "default"
                }
              />
            </div>
          </form>
        </section>
      )}
    </section>
  );
}
