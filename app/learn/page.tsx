import { redirect } from "next/navigation";
import { createV2Client } from "@/lib/supabase/server";

export default async function LearnRedirect() {
  const db = await createV2Client();
  const {data:{user}}=await db.auth.getUser();
  redirect(user ? "/dashboard/course" : "/course");
}
