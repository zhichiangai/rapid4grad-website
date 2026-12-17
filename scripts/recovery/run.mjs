import { rotate } from "./retention.mjs";
import { execFileSync } from "node:child_process";
import { encrypt, decrypt } from "./crypto.mjs";
import { verifyArchive, isolatedRestore } from "./restore.mjs";
const env = process.env;
const folder = env.DRIVE_FOLDER_ID;
const ref = "ktfvscyxsdrcrbaemlbl";
const base = "https://www.googleapis.com";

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
      "docker",
      [
        "run",
        "--rm",
        "--mount",
        "type=bind,source=" +
          env.PG_CA_PATH +
          ",target=/tmp/rapid-ca.crt,readonly",
        ...[
          "PGHOST",
          "PGUSER",
          "PGPASSWORD",
          "PGDATABASE",
          "PGSSLMODE",
          "PGSSLROOTCERT",
          "PGCONNECT_TIMEOUT",
          "PGOPTIONS",
        ].flatMap((k) => ["-e", k]),
        "postgres:17",
        "pg_dump",
        "-Fc",
        "--no-password",
        "--lock-wait-timeout=20s",
      ],
      undefined,
      {
        PGHOST: url.hostname,
        PGUSER: url.username,
        PGPASSWORD: decodeURIComponent(url.password),
        PGDATABASE: "postgres",
        PGSSLMODE: "verify-full",
        PGSSLROOTCERT: "/tmp/rapid-ca.crt",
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
        body: JSON.stringify({ name: version + ".pending", parents: [folder] }),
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
  if (!source) {
    verifyArchive(archive);
    stage = "Drive verification marker";
    const description = "rapid-verified-v1:" + file.id + ":" + bytes.length;
    const marked = await (
      await http(
        base +
          "/drive/v3/files/" +
          encodeURIComponent(file.id) +
          "?fields=id,name,description,size",
        {
          method: "PATCH",
          headers: { ...headers, "Content-Type": "application/json" },
          body: JSON.stringify({ name: version, description }),
        },
      )
    ).json();
    check(
      marked.id === file.id &&
        marked.name === version &&
        marked.description === description &&
        Number(marked.size) === bytes.length,
    );
    console.log("Drive verified", id, bytes.length);
    stage = "retention";
    await rotate(http,headers,folder,file.id);
    return;
  }
  stage = "isolated PostgreSQL restore";
  isolatedRestore(archive);
  console.log("Isolated restore verified", source);
}
main().catch(() => {
  console.error("Failed at " + stage);
  process.exitCode = 1;
});
