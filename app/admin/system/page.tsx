import BackupPanel from "./BackupPanel";
import { backupStatus } from "./actions";
export const dynamic = "force-dynamic";
export default async function System() {
  const status = await backupStatus();
  return (
    <section className="space-y-5">
      <h1 className="text-2xl font-semibold">備份與還原</h1>
      <p className="text-slate-300">選擇日期可在隔離環境驗證舊版本。正式資料會保持原狀。</p>
      <BackupPanel {...status} now={Date.now()} />
    </section>
  );
}
