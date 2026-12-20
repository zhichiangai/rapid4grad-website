import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { isSafeNextPath } from "../lib/workspace/access";

function readSource(path: string) {
  return readFileSync(fileURLToPath(new URL(path, import.meta.url)), "utf8");
}

const loginPage = readSource("../app/login/page.tsx");
const callbackRoute = readSource("../app/auth/callback/route.ts");
const forgotPage = readSource("../app/forgot-password/page.tsx");
const resetPage = readSource("../app/reset-password/page.tsx");
test("safe redirect rejects browser-normalized external paths", () => {
  assert.equal(isSafeNextPath("/dashboard"), true);
  assert.equal(isSafeNextPath("/account/security"), true);
  assert.equal(isSafeNextPath("https://evil.example"), false);
  assert.equal(isSafeNextPath("//evil.example"), false);
  assert.equal(isSafeNextPath("/\\\\evil.example"), false);
  assert.equal(isSafeNextPath("/dashboard\u0000"), false);
});

test("no public recovery, link or password management", () => {
  for (const page of [forgotPage, resetPage]) assert.match(page, /redirect\("\/login"\)/);
  assert.doesNotMatch(loginPage + callbackRoute + readSource("../app/account/security/page.tsx"), /updateUser|unlinkIdentity|reset-password|forgot-password/);
  assert.match(callbackRoute, /!code \|\| flow/);
});
