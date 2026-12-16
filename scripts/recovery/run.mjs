import { execFileSync } from "node:child_process";
import { encrypt, decrypt } from "./crypto.mjs";
import { randomUUID } from "node:crypto";
const env = process.env;
const folder = env.DRIVE_FOLDER_ID;
const ref = "ktfvscyxsdrcrbaemlbl";
const base = "https://www.googleapis.com";
const db = "/usr/lib/postgresql/17/bin/";
const plain = { PATH: env.PATH, HOME: env.HOME };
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
async function http(url, options = {}) {
  const r = await fetch(url, {
    ...options,
    redirect: "error",
    signal: AbortSignal.timeout(180000),
  });
  check(r.ok);
  return r;
}
let stage = "configuration";
async function main() {
  const source = env.SOURCE || "";
  const id = source || env.GITHUB_RUN_ID;
  check(
    /^\d{1,20}$/.test(id) &&
      /^[\w-]{10,}$/.test(folder || "") &&
      env.GITHUB_REF === "refs/heads/main",
  );
  const version = "rapid-" + ref + "-" + id + ".dump.gcm";
  stage = "Drive authorization";
  const token = await (
    await http("https://oauth2.googleapis.com/token", {
      method: "POST",
      body: new URLSearchParams({
        client_id: env.DRIVE_CLIENT_ID,
        client_secret: env.DRIVE_CLIENT_SECRET,
        refresh_token: env.DRIVE_REFRESH_TOKEN,
        grant_type: "refresh_token",
      }),
    })
  ).json();
  check(token.access_token);
  const headers = { Authorization: "Bearer " + token.access_token };
  const query = new URLSearchParams({
    q:
      "'" +
      folder +
      "' in parents and trashed=false and name='" +
      version +
      "'",
    fields: "files(id,size),nextPageToken",
  });
  const found = await (
    await http(base + "/drive/v3/files?" + query, { headers })
  ).json();
  check(!found.nextPageToken);
  let file;
  let original;
  if (!source && !found.files.length) {
    stage = "PostgreSQL export";
    const url = new URL(env.BACKUP_DB_URL);
    check(
      ["postgres:", "postgresql:"].includes(url.protocol) &&
        ((url.hostname === "db." + ref + ".supabase.co" &&
          url.username === "postgres") ||
          (url.hostname.endsWith(".pooler.supabase.com") &&
            url.username === "postgres." + ref)) &&
        (!url.port || url.port === "5432") &&
        url.pathname === "/postgres",
    );
    original = run(
      db + "pg_dump",
      ["-Fc", "--no-password", "--lock-wait-timeout=20s"],
      undefined,
      {
        PGHOST: url.hostname,
        PGUSER: url.username,
        PGPASSWORD: decodeURIComponent(url.password),
        PGDATABASE: "postgres",
        PGSSLMODE: "verify-full",
        PGSSLROOTCERT: env.PG_CA_PATH,
        PGCONNECT_TIMEOUT: "15",
        PGOPTIONS: "-c default_transaction_read_only=on",
      },
    );
    check(original.subarray(0, 5).toString() === "PGDMP");
    const encrypted = encrypt(original, version, env.BACKUP_KEY);
    stage = "Drive upload";
    const init = await http(
      base + "/upload/drive/v3/files?uploadType=resumable&fields=id,size",
      {
        method: "POST",
        headers: {
          ...headers,
          "Content-Type": "application/json",
          "X-Upload-Content-Length": String(encrypted.length),
        },
        body: JSON.stringify({ name: version, parents: [folder] }),
      },
    );
    const location = new URL(init.headers.get("location"));
    check(location.origin === base);
    file = await (
      await http(location, {
        method: "PUT",
        headers: { "Content-Type": "application/octet-stream" },
        body: encrypted,
      })
    ).json();
  } else {
    check(found.files.length === 1);
    file = found.files[0];
  }
  stage = "encrypted archive verification";
  check(file.id && Number(file.size) > 28 && Number(file.size) < 540000000);
  const bytes = Buffer.from(
    await (
      await http(
        base + "/drive/v3/files/" + encodeURIComponent(file.id) + "?alt=media",
        { headers },
      )
    ).arrayBuffer(),
  );
  const archive = decrypt(bytes, version, env.BACKUP_KEY);
  check(!original || archive.equals(original));
  const list = run(db + "pg_restore", ["--list"], archive).toString();
  check(
    list.includes("TABLE DATA public profiles ") &&
      list.includes("TABLE DATA auth users "),
  );
  if (!source) {
    console.log("Drive verified", id, bytes.length);
    return;
  }
  stage = "isolated PostgreSQL restore";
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
    if (/ SCHEMA - public /m.test(list)) sql("drop schema public;");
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
      ],
      archive,
    );
    sql(
      "select count(*) from auth.users; select count(*) from public.profiles; select count(*) from public.meetings; select count(*) from storage.objects;",
    );
  } finally {
    run("docker", ["rm", "-f", name]);
  }
  console.log("Isolated restore verified", source);
}
main().catch(() => {
  console.error("Failed at " + stage);
  process.exitCode = 1;
});
