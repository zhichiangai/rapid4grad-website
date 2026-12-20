import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { readFileSync, readdirSync } from "node:fs";
export async function isolatedDatabase(before?: string) {
  const db = new PGlite({ extensions: { pgcrypto } });
  await db.exec(`
 create role supabase_auth_admin; create role anon; create role authenticated; create role service_role bypassrls;
 create schema auth; create schema storage; create schema extensions;
 create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,raw_user_meta_data jsonb,created_at timestamptz default now());
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 grant usage on schema auth to authenticated, service_role, anon;
 create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
 create table storage.objects(id uuid primary key,bucket_id text,name text,owner uuid,owner_id text);
 create function storage.foldername(text) returns text[] language sql as $$select string_to_array($1,'/')$$;
 `);
  const dir = "supabase/migrations/";
  for (const name of readdirSync(dir)
    .filter((n) => n.endsWith(".sql") && (!before || n < before))
    .sort()) {
    try {
      await db.exec(readFileSync(dir + name, "utf8"));
    } catch (e) {
      throw new Error(name + ": " + (e as Error).message);
    }
  }
  return db;
}
