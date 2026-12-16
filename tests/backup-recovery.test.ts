import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { encrypt, decrypt } from "../scripts/recovery/crypto.mjs";
import { stamp, confirmation, canRestore } from "../lib/admin/backups";
test("Taipei midnight and exact snapshot verification", () => {
  const a = {
    id: "104",
    at: "2026-12-16T16:00:00Z",
    source: "",
    state: "success",
  };
  const b = { ...a, id: "105" };
  assert.equal(stamp(a.at), "2026-12-17 00:00:00");
  assert.equal(canRestore([a, b], "104", confirmation(a)), true);
  assert.equal(canRestore([a, b], "105", confirmation(a)), false);
  assert.equal(
    canRestore([{ ...a, source: "98" }], "104", confirmation(a)),
    false,
  );
  assert.equal(
    canRestore([{ ...a, state: "failure" }], "104", confirmation(a)),
    false,
  );
  assert.equal(canRestore([], "104", confirmation(a)), false);
});
test("Encrypted snapshots reject swapped dates, wrong keys, truncation and corruption", () => {
  const secret = randomBytes(32).toString("base64");
  const raw = randomBytes(32768);
  const data = encrypt(raw, "104", secret);
  assert.deepEqual(decrypt(data, "104", secret), raw);
  assert.throws(() => decrypt(data, "105", secret));
  assert.throws(() => decrypt(data, "104", randomBytes(32).toString("base64")));
  assert.throws(() => decrypt(data.subarray(1), "104", secret));
  data[50] ^= 1;
  assert.throws(() => decrypt(data, "104", secret));
});
