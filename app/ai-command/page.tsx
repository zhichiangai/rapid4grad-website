import {redirect} from "next/navigation";
import {createClient} from "@/lib/supabase/server";
export default async function Command(){
 const {data:{user}}=await (await createClient()).auth.getUser();
 redirect(user?"/dashboard/ai-command":"/login?next=/dashboard/ai-command");
}
