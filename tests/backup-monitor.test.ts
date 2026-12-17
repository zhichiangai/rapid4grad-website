import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const code = readFileSync("scripts/recovery/Monitor.gs", "utf8");
const prefix = "rapid-ktfvscyxsdrcrbaemlbl-101.dump.gcm";
const now = Date.parse("2026-12-17T07:00:00+08:00");
const good = {
  getName: () => prefix,
  getId: () => "x",
  getDescription: () => "rapid-verified-v1:x:400",
  getSize: () => 400,
  getDateCreated: () => new Date(now - 4 * 3600000),
};
function alerts(files: (typeof good)[] | null) {
  const messages: string[] = [];
  const context = {
    Date: class extends Date {
      static now() {
        return now;
      }
    },
    console: { log: () => {} },
    PropertiesService: {
      getScriptProperties: () => ({ getProperty: (key: string) => key }),
    },
    DriveApp: {
      getFolderById: () => {
        if (!files) throw Error("inaccessible");
        return {
          getFiles: () => ({
            hasNext: () => files.length > 0,
            next: () => files.pop(),
          }),
        };
      },
    },
    MailApp: { sendEmail: (to: string) => messages.push(to) },
  };
  runInNewContext(code + "\ncheckRapidBackup()", context, { timeout: 1000 });
  return messages;
}
test("monitor accepts only a verified Taipei-day archive", () => {
  assert.deepEqual(alerts([good]), []);
  assert.deepEqual(
    alerts([{ ...good, getDateCreated: () => new Date(now - 7 * 3600000) }]),
    [],
  );
  for (const files of [
    null,
    [],
    [{ ...good, getName: () => prefix + ".pending" }],
    [{ ...good, getId: () => "copy" }],
    [{ ...good, getDescription: () => "" }],
    [{ ...good, getSize: () => 399 }],
    [{ ...good, getDateCreated: () => new Date(now - 7 * 3600000 - 1) }],
  ]) {
    assert.deepEqual(alerts(files), ["ALERT_TO"]);
  }
});
