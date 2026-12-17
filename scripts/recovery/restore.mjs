import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
const plain = { PATH: process.env.PATH, HOME: process.env.HOME };
function check(ok) {
  if (!ok) throw Error("check failed");
}
function run(bin, args, input, extra = {}) {
  return execFileSync(bin, args, {
    input,
    env: { ...plain, ...extra },
    maxBuffer: 512 * 1024 * 1024,
    stdio: ["pipe", "pipe", "pipe"],
  });
}
export function verifyArchive(archive) {
  const list = run(
    "docker",
    [
      "run",
      "--rm",
      "--network=none",
      "-i",
      "postgres:17",
      "pg_restore",
      "--list",
    ],
    archive,
  ).toString();
  check(
    list.includes("TABLE DATA public profiles ") &&
      list.includes("TABLE DATA auth users "),
  );
  return list;
}
export function isolatedRestore(archive) {
  verifyArchive(archive);
  const name = "rapid-" + randomUUID();
  const docker = (args, input) =>
    run("docker", ["exec", "-i", name, ...args], input);
  const sql = (q) =>
    docker(
      [
        "psql",
        "-XAt",
        "-v",
        "ON_ERROR_STOP=1",
        "-U",
        "postgres",
        "-d",
        "postgres",
      ],
      q,
    );
  run("docker", [
    "run",
    "-d",
    "--rm",
    "--network=none",
    "--name",
    name,
    "-e",
    "POSTGRES_HOST_AUTH_METHOD=trust",
    "postgres:17",
  ]);
  try {
    docker([
      "sh",
      "-c",
      "for i in $(seq 1 60); do pg_isready -U postgres -h 127.0.0.1 && exit 0; sleep 1; done; exit 1",
    ]);
    sql(
      'create role anon; create role authenticated; create role service_role; create role supabase_auth_admin; create role supabase_storage_admin; create schema extensions; create extension pgcrypto schema extensions; create extension "uuid-ossp" schema extensions; ',
    );
    // pg_restore -n filters out the namespace definitions themselves.
    sql("create schema auth; create schema storage; create schema app_private;");
    try {
      docker(
        [
          "pg_restore",
          "-U",
          "postgres",
          "-d",
          "postgres",
          "--no-owner",
          "--no-privileges",
          "--single-transaction",
          "-n",
          "public",
          "-n",
          "auth",
          "-n",
          "storage",
          "-n",
          "app_private",
        ],
        archive,
      );
    } catch (err) {
      // Public workflow logs must never include SQL text or row values.
      const msg = String(err.stderr || "");
      const diagnostics = [
        ["role", /role .* does not exist/],
        ["schema", /schema .* does not exist/],
        ["function", /function .* does not exist/],
        ["type", /type .* does not exist/],
        ["relation", /relation .* does not exist/],
        ["extension", /extension .* is not available/],
        ["duplicate", /already exists/],
        ["permission", /permission denied/],
        ["constraint", /violates .*constraint/],
        ["configuration", /unrecognized configuration parameter/],
        ["syntax", /syntax error/],
      ];
      const category = diagnostics.find(([, re]) => re.test(msg))?.[0] || "other";
      const known = ["supabase_admin","authenticator","supabase_realtime_admin","supabase_functions_admin","pgsodium","vault","realtime","pg_stat_statements","graphql_public","supabase_read_only_user","supabase_replication_admin","pgbouncer","dashboard_user","pg_graphql","supabase_etl_admin","supabase_storage_admin","supabase_auth_admin"];
      console.error("Restore category",category,known.filter(k=>msg.includes(k)).join(","));
      throw Error("Restore failed");
    }
    return sql(
      "select count(*) from auth.users; select count(*) from public.profiles; select count(*) from public.meetings; select count(*) from storage.objects;",
    )
      .toString()
      .trim();
  } finally {
    run("docker", ["rm", "-f", name]);
  }
}
