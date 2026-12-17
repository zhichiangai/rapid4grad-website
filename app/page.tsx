import Visit from "@/components/home/Visit";
import { HomepagePositioning } from "@/components/home/HomepagePositioning";
import { createClient } from "@/lib/supabase/server";
export default async function Home() {
  const db = await createClient();
  const {
    data: { user },
  } = await db.auth.getUser();
  const profile = user
    ? (
        await db
          .from("profiles")
          .select("role,account_status")
          .eq("id", user.id)
          .maybeSingle()
      ).data
    : null;
  return (
    <>
      <Visit />
      <HomepagePositioning
        signedIn={!!user}
        admin={profile?.role === "admin" && profile.account_status === "active"}
      />
    </>
  );
}
