import assert from "node:assert/strict";
import test from "node:test";
import { cancelActiveActivities, upsertActivity } from "../src/lib/ai/activity-state.mjs";

const event = (status) => ({
  id: "request-1",
  toolId: "web_research",
  name: "Pesquisa na web",
  status,
  history: [status],
});

test("retains each real lifecycle transition for the expandable activity list", () => {
  let activities = [];
  for (const status of ["requested", "validating", "running", "completed"]) {
    activities = upsertActivity(activities, event(status));
  }

  assert.equal(activities.length, 1);
  assert.equal(activities[0].status, "completed");
  assert.deepEqual(activities[0].history, ["requested", "validating", "running", "completed"]);
});

test("preserves failed work and marks only active work cancelled", () => {
  const activities = [
    { ...event("running"), history: ["requested", "running"] },
    { ...event("failed"), history: ["requested", "failed"] },
    { ...event("completed"), history: ["requested", "completed"] },
  ];

  assert.deepEqual(
    cancelActiveActivities(activities).map(({ status, history }) => ({ status, history })),
    [
      { status: "cancelled", history: ["requested", "running", "cancelled"] },
      { status: "failed", history: ["requested", "failed"] },
      { status: "completed", history: ["requested", "completed"] },
    ],
  );
});
