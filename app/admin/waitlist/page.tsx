import { requireAdminContext } from "@/lib/admin/authorization";
import { createAdminClient } from "@/lib/supabase/server";
export default async function Waitlist() {
  await requireAdminContext("/admin/waitlist");
  const { data, error } = await createAdminClient()
    .from("course_waitlist")
    .select("student,created_at,profiles(email)")
    .order("created_at", { ascending: false })
    .limit(100);
  return (
    <section>
      <h1 className="mb-6 text-3xl font-semibold">課程候補 · 最近 100 位</h1>
      {error
        ? "無法讀取名單"
        : data?.length
          ? data.map((r) => (
              <div
                className="flex flex-wrap justify-between gap-2 border-b border-white/10 py-4"
                key={r.student}
              >
                <span className="break-all">
                  {(Array.isArray(r.profiles) ? r.profiles[0] : r.profiles)
                    ?.email ?? "未提供信箱"}
                </span>
                {new Date(r.created_at).toLocaleDateString("zh-TW", {
                  timeZone: "Asia/Taipei",
                })}
              </div>
            ))
          : "目前尚無候補"}
    </section>
  );
}
