import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

const read = (path: string) => fs.readFileSync(path, "utf8");

test("Student workspace exposes a real-mode logout control", () => {
  const workspace = read("components/workspace/StudentWorkspaceNavigation.tsx");
  const signOut = read("components/workspace/StudentSignOutButton.tsx");

  assert.match(workspace, /!previewMode.*StudentSignOutButton/);
  assert.match(signOut, /auth\.signOut\(\)/);
  assert.match(signOut, /router\.replace\("\/login"\)/);
  assert.match(signOut, /登出失敗，請稍後再試。/);
});
