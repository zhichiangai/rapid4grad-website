import { createAdminClient } from "@/lib/supabase/server";
export async function POST(req: Request) {
  const raw = await req.text();
  if (!/^(visit|start|finish|tool|signup|email|copy:[0-9])$/.test(raw))
    return new Response(null, { status: 400 });
  const [event, id] = raw.split(":");
  const { error } = await createAdminClient()
    .from("research_events")
    .insert({ event, scenario: id === undefined ? null : Number(id) });
  return new Response(null, { status: error ? 503 : 204 });
}
