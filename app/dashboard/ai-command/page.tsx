import { QuickPrompt } from "@/components/ai-command/QuickPrompt";

export const metadata = { title: "AI 工具箱" };

export default function AiCommandPage() {
  return (
    <main className="min-h-screen bg-slate-950 text-white">
      <QuickPrompt />
    </main>
  );
}
