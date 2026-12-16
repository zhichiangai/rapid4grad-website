import { existsSync, readFileSync } from "node:fs";
import assert from "node:assert/strict";
import test from "node:test";
import { isolatedDatabase } from "./isolated-db";
for (const route of [
  "professor",
  "dashboard/lab-join",
  "api/professor",
  "api/labs",
  "admin/labs",
  "admin/subscriptions",
  "admin/pdf-credits",
  "billing",
  "api/billing/checkout",
  "api/billing/trial",
  "api/billing/cancel",
]) {
  test("retired route " + route, () => {
    assert.ok(
      !existsSync("app/" + route + "/page.tsx") &&
        !existsSync("app/" + route + "/route.ts"),
    );
  });
}
test("admin preview is student-only and protected", () => {
  const page = readFileSync("app/admin/previews/page.tsx", "utf8");
  assert.match(page, /requireAdminContext/);
  assert.match(page, /previewMode/);
  assert.doesNotMatch(page, /professor/i);
});
test("summary is aggregate-only and unavailable to students", async () => {
  const db = await isolatedDatabase();
  try {
    await db.exec(
      "insert into research_events(event) values ('visit');set role authenticated",
    );
    await assert.rejects(
      db.query("select operations_summary()"),
      /permission denied/,
    );
    await assert.rejects(
      db.query("select * from research_events"),
      /permission denied/,
    );
    await db.exec("reset role");
    assert.equal(
      (
        await db.query<{ visits: string }>(
          "select operations_summary()->'events'->>'visit' as visits",
        )
      ).rows[0].visits,
      "1",
    );
  } finally {
    await db.close();
  }
});
