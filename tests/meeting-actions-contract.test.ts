import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { groupStudentActions, isActionDueSoon, isActionOverdue } from "../lib/meeting-actions/action-domain";

const action = (overrides: Record<string, unknown> = {}) => ({
  id: "a", meeting_id: "m", lab_id: "l", student_user_id: "s", title: "next", owner_type: "student" as const, owner_user_id: "s", due_date: null, status: "todo" as const, completed_at: null, created_at: "2026-01-01T00:00:00Z", updated_at: "2026-01-01T00:00:00Z", ...overrides,
});

test("Meeting Actions domain groups Taipei due dates and limits history", () => {
  const groups = groupStudentActions([
    action({ id: "overdue", due_date: "2026-07-18" }),
    action({ id: "soon", due_date: "2026-07-25" }),
    action({ id: "later", due_date: "2026-08-10" }),
    action({ id: "done", status: "done", completed_at: "2026-07-20T00:00:00Z", updated_at: "2026-07-20T00:00:00Z" }),
  ], "2026-07-20");
  assert.deepEqual(groups.overdue.map((item) => item.id), ["overdue"]);
  assert.deepEqual(groups.dueSoon.map((item) => item.id), ["soon"]);
  assert.deepEqual(groups.otherOpen.map((item) => item.id), ["later"]);
  assert.deepEqual(groups.history.map((item) => item.id), ["done"]);
  assert.equal(isActionOverdue(action({ due_date: "2026-07-19" }), "2026-07-20"), true);
  assert.equal(isActionDueSoon(action({ due_date: "2026-08-03" }), "2026-07-20"), true);
});

test("Meeting Actions server boundary derives ownership and forbids delete", () => {
  const actions = fs.readFileSync("app/dashboard/actions/actions.ts", "utf8");
  assert.match(actions, /requireActiveUser/);
  assert.match(actions, /meeting\.status !== "completed"/);
  assert.match(actions, /ownerUserId = meeting\.student_user_id/);
  assert.match(actions, /completed_at: nextStatus === "done"/);
  assert.doesNotMatch(actions, /\.delete\(/);
  assert.doesNotMatch(actions, /owner_user_id.*formData/);
  assert.match(actions, /\["edit", "start", "todo", "done", "cancel"\]/);
  assert.match(actions, /includes\(intent\)/);
});

test("Student Action Center keeps Personal actions writable and rejects shared writes", () => {
  const page = fs.readFileSync("app/dashboard/actions/page.tsx", "utf8");
  const center = fs.readFileSync("components/meeting-actions/StudentActionCenter.tsx", "utf8");
  assert.doesNotMatch(page, /context\.supabase\.from\("subscriptions"\)/);
  assert.match(page, /canWrite/);
  assert.match(page, /context\.profile\.role !== "student"/);
  assert.match(center, /action\.lab_id === null/);
  assert.doesNotMatch(center, /activeLabId/);
});

test("Professor Action cards do not link to the Student Meeting route", () => {
  const list = fs.readFileSync("components/meeting-actions/MeetingActionList.tsx", "utf8");
  const card = fs.readFileSync("components/meeting-actions/ActionCard.tsx", "utf8");
  assert.doesNotMatch(list, /meetingHref/);
  assert.match(card, /meetingHref\?/);
  assert.match(card, /meetingHref \? <Link/);
});

test("Meeting Actions UI keeps completed-only creation and read-only supervisor actions", () => {
  const center = fs.readFileSync("components/meetings/MeetingCenter.tsx", "utf8");
  const list = fs.readFileSync("components/meeting-actions/MeetingActionList.tsx", "utf8");
  const nav = fs.readFileSync("components/workspace/StudentWorkspaceNavigation.tsx", "utf8");
  assert.match(center, /meeting\.status === "completed"/);
  assert.match(list, /canWrite/);
  assert.doesNotMatch(nav, /\/dashboard\/actions/);
});
