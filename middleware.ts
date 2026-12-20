import { createServerClient } from "@supabase/ssr";
import { NextRequest, NextResponse } from "next/server";
import { assertEnvironmentSafety } from "@/lib/runtime/environment";

function isProtectedPath(pathname: string) {
  return pathname === "/dashboard" || pathname.startsWith("/dashboard/");
}

function isAdminPath(pathname: string) {
  return pathname === "/admin" || pathname.startsWith("/admin/");
}

export async function middleware(request: NextRequest) {
  assertEnvironmentSafety();
  // Route hint only. All authorization stays in middleware and the server guards.
  request.headers.delete("x-rapid-desk-entry");
  if(request.method==="GET" && request.nextUrl.pathname==="/dashboard"
    && ["","projects"].includes(request.nextUrl.searchParams.get("view")??"")
    && !request.headers.has("rsc")) {
    request.headers.set("x-rapid-desk-entry","1");
  }
  const start = performance.now();
  let supabaseResponse = NextResponse.next({
    request,
  });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => {
            request.cookies.set(name, value);
          });

          supabaseResponse = NextResponse.next({
            request,
          });

          cookiesToSet.forEach(({ name, value, options }) => {
            supabaseResponse.cookies.set(name, value, options);
          });
        },
      },
    },
  );

  // These two GET entry points always verify getUser AND the active profile
  // on the server. For Meeting this also holds for RSC via loadStudentMeetings.
  // Only refresh cookies here. Never authorize from getSession or its payload.
  const entry=request.nextUrl.pathname;
  if(request.method==="GET" && (
    entry==="/dashboard/meetings" ||
    (entry==="/dashboard" && request.headers.get("sec-fetch-dest")==="document" && !request.headers.has("rsc"))
  )){
    const {data,error}=await supabase.auth.getSession();
    if(!error && data.session){
      supabaseResponse.headers.set("Cache-Control","private, no-store");
      supabaseResponse.headers.set("Server-Timing",`refresh;dur=${Math.round(performance.now()-start)}`);
      return supabaseResponse;
    }
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const verified = performance.now();
  const { pathname } = request.nextUrl;
  function redirectWithinSite(url: typeof request.nextUrl){
    const local=process.env.NEXT_PUBLIC_SITE_URL;
    if(process.env.RAPID_ENV==="local" && local && /^http:\/\/127\.0\.0\.1:\d+$/.test(local) && request.headers.get("host")===new URL(local).host){
      return NextResponse.redirect(new URL(url.pathname+url.search,local));
    }
    return NextResponse.redirect(url);
  }
  const isProtected = isProtectedPath(pathname) || isAdminPath(pathname);

  if (!user && isProtected) {
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = isAdminPath(pathname) ? "/admin-login" : "/login";
    redirectUrl.searchParams.set("next", pathname + request.nextUrl.search);
    return redirectWithinSite(redirectUrl);
  }

  if (!user) {
    return supabaseResponse;
  }

  const { data: profile, error } = await supabase
    .from("profiles")
    .select("role,account_status")
    .eq("id", user.id)
    .maybeSingle();

  if (error || !profile) {
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = "/login";
    redirectUrl.searchParams.set("error", "profile_unavailable");
    return redirectWithinSite(redirectUrl);
  }

  if (profile.account_status !== "active" || profile.role === "professor") {
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = "/account-suspended";
    redirectUrl.search = "";
    return redirectWithinSite(redirectUrl);
  }

  if (isAdminPath(pathname) && profile.role !== "admin") {
    return new NextResponse(
      '<!doctype html><html lang="zh-Hant"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>需要管理員權限</title><body style="background:#020617;color:#f1f5f9;font-family:sans-serif;text-align:center;padding:18vh 1rem"><h1>需要管理員權限</h1><p>你的學生帳號可以繼續使用研究工作台。</p><a style="color:#a5f3fc" href="/dashboard">回研究工作台 →</a></body></html>',
      {status:403,headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"private, no-store"}}
    );
  }

  supabaseResponse.headers.set("Server-Timing",
    `auth;dur=${Math.round(verified-start)}, role;dur=${Math.round(performance.now()-verified)}`);
  return supabaseResponse;
}

export const config = {
  matcher: ["/dashboard/:path*", "/admin/:path*"],
};
