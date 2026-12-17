import assert from "node:assert/strict";
import { test } from "node:test";
import { summarizeAgentActivity } from "./agent-summary.js";

test("summarizes only fresh telemetry and actual saved allocation cycles", () => {
  const now = Date.parse("2026-12-15T12:00:00Z");
  const summary = summarizeAgentActivity({
    now,
    runs: [{ id: "9", createdAt: "2026-12-15T11:59:00Z" }],
    devices: [
      {
        deviceId: "GW-NORTH-019",
        reading: {
          measuredAt: "2026-12-15T11:59:50Z",
          powerKw: 0.25,
          energyKwh: 12.5,
        },
      },
      {
        deviceId: "NODE-7F2A",
        reading: {
          measuredAt: "2026-12-15T11:58:00Z",
          powerKw: 0.4,
          energyKwh: 20,
        },
      },
      { deviceId: "NODE-3C11", reading: null },
    ],
  });

  assert.equal(summary.activeMeters, 1);
  assert.equal(summary.devicesWithReadings, 2);
  assert.equal(summary.totalMeters, 3);
  assert.equal(summary.livePowerKw, 0.25);
  assert.equal(summary.reportedEnergyKwh, 12.5);
  assert.equal(summary.latestRun.id, "9");
  assert.equal(summary.agents[0].status, "Nominal");
  assert.equal(summary.agents[1].status, "Nominal");
});

test("does not treat stale, future, or invalid timestamps as live telemetry", () => {
  const summary = summarizeAgentActivity({
    now: Date.parse("2026-12-15T12:00:00Z"),
    runs: [],
    devices: [
      { deviceId: "stale", reading: { measuredAt: "2026-12-15T11:59:00Z", powerKw: 1 } },
      { deviceId: "future", reading: { measuredAt: "2026-12-15T12:01:00Z", powerKw: 2 } },
      { deviceId: "invalid", reading: { measuredAt: "not-a-date", powerKw: 3 } },
    ],
  });

  assert.equal(summary.activeMeters, 0);
  assert.equal(summary.livePowerKw, 0);
  assert.equal(summary.agents[0].status, "Standby");
  assert.equal(summary.agents[1].status, "Standby");
});
