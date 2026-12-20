import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  getAvailableWorkspaces,
  getDefaultWorkspacePath,
  isSafeNextPath,
} from "../lib/workspace/access";

function readSource(path: string) {
  return readFileSync(fileURLToPath(new URL(path, import.meta.url)), "utf8");
}

const loginPage = readSource("../app/login/page.tsx");
const loginRoute = readSource("../app/auth/login/route.ts");
const callbackRoute = readSource("../app/auth/callback/route.ts");
const emailLoginRoute = readSource("../app/auth/email-login/route.ts");
const signupPage = readSource("../app/signup/page.tsx");
const signupRoute = readSource("../app/auth/signup/route.ts");
const accountSecurityPage = readSource("../app/account/security/page.tsx");
const studentNavigation = readSource(
  "../components/workspace/StudentWorkspaceNavigation.tsx",
);

test("OAuth starts and completes on the current request origin", () => {
  assert.match(loginPage, /\/auth\/login/);
  assert.match(loginRoute, /new URL\("\/auth\/callback", requestUrl\.origin\)/);
  assert.match(loginRoute, /callbackUrl\.searchParams\.set\("next", nextPath\)/);
  assert.match(callbackRoute, /const origin = requestUrl\.origin/);
  assert.match(callbackRoute, /new URL\(nextPath, request\.url\)/);
  assert.doesNotMatch(loginPage, /NEXT_PUBLIC_SITE_URL/);
  assert.doesNotMatch(loginRoute, /NEXT_PUBLIC_SITE_URL|rapid4grad\.com/);
  assert.doesNotMatch(callbackRoute, /NEXT_PUBLIC_SITE_URL|rapid4grad\.com/);
});

test("safe next accepts only same-site relative paths", () => {
  assert.equal(isSafeNextPath("/dashboard"), true);
  assert.equal(isSafeNextPath("/professor/dashboard"), true);
  assert.equal(isSafeNextPath("https://evil.example/path"), false);
  assert.equal(isSafeNextPath("//evil.example/path"), false);
  assert.equal(isSafeNextPath("dashboard"), false);
  assert.equal(isSafeNextPath(null), false);
});

test("workspace fallback remains role-specific", () => {
  assert.equal(getDefaultWorkspacePath("student"), "/dashboard");
  assert.equal(getDefaultWorkspacePath("professor"), "/account-suspended");
  assert.equal(getDefaultWorkspacePath("admin"), "/admin");
  assert.deepEqual(getAvailableWorkspaces("student"), ["student"]);
  assert.deepEqual(getAvailableWorkspaces("professor"), []);
  assert.deepEqual(getAvailableWorkspaces("admin"), [
    "student",
    "admin",
  ]);
});

test("only designated accounts reach password auth", () => {
  assert.doesNotMatch(loginPage, /password|internal-login|email-login/i);
  assert.match(loginPage, /使用 Google 登入/);
  assert.match(emailLoginRoute, /rapid_test_login_id[\s\S]+!tester[\s\S]+signInWithPassword/);
  assert.match(emailLoginRoute, /data.user.id !== tester/);
  assert.match(signupPage, /login\/page/);
  assert.match(signupRoute, /410/);
  assert.doesNotMatch(signupRoute, /signUp/);
  assert.match(accountSecurityPage, /requireActiveUser/);
  assert.match(studentNavigation, /account\/security/);
});

test("new-user profile trigger remains student-only without a migration", () => {
  const coreMigration = readSource("../supabase/migrations/002_phase1_core.sql");
  assert.match(coreMigration, /role public\.profile_role NOT NULL DEFAULT 'student'/);
  assert.match(coreMigration, /'student'::public\.profile_role/);
  assert.doesNotMatch(coreMigration, /raw_user_meta_data\s*->>\s*['"]role/);
  assert.doesNotMatch(signupRoute, /CREATE TABLE|ALTER TABLE|DROP TABLE|RLS/);
});
