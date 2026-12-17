import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { encrypt, decrypt } from "./crypto.mjs";
import { isolatedRestore } from "./restore.mjs";

const name = "fixture-" + randomUUID();
const docker = (args, input) => execFileSync("docker", args, { input });
const exec = (args, input) => docker(["exec", "-i", name, ...args], input);
docker([
  "run",
  "--rm",
  "-d",
  "--network=none",
  "--name",
  name,
  "-e",
  "POSTGRES_HOST_AUTH_METHOD=trust",
  "postgres:17",
]);
try {
  exec([
    "sh",
    "-c",
    "for i in $(seq 1 60); do pg_isready -U postgres -h 127.0.0.1 && exit 0; sleep 1; done; exit 1",
  ]);
  const sql = (q) =>
    exec(["psql", "-XAt", "-v", "ON_ERROR_STOP=1", "-U", "postgres"], q);
  sql(`create schema auth;create schema storage;create schema app_private;
 create function app_private.allowed(integer) returns boolean language sql as 'select $1 > 0';
 create table auth.users(id integer primary key);
 create table public.profiles(id integer primary key references auth.users);
 create table public.meetings(id integer primary key,owner_id integer references public.profiles);
 create table storage.objects(id integer primary key);
 insert into auth.users values (1),(2);insert into public.profiles values (1),(2);
 insert into public.meetings values(10,1);alter table public.meetings enable row level security;
 create policy meeting_read on public.meetings for select using (app_private.allowed(owner_id));`);
  const key = randomBytes(32).toString("base64");
  const dump = (id) =>
    encrypt(
      exec(["pg_dump", "-U", "postgres", "-Fc", "--no-password", "postgres"]),
      id,
      key,
    );
  const first = dump("101");
  sql("insert into public.meetings values (11,2)");
  const second = dump("102");
  assert.throws(() => decrypt(first, "102", key));
  assert.equal(isolatedRestore(decrypt(first, "101", key)), "2\n2\n1\n0");
  assert.equal(isolatedRestore(decrypt(second, "102", key)), "2\n2\n2\n0");
  assert.equal(
    sql("select count(*) from public.meetings").toString().trim(),
    "2",
  );
  console.log(
    "PASS two PostgreSQL 17 snapshots; independent restores and source unchanged",
  );
} finally {
  docker(["rm", "-f", name]);
}
