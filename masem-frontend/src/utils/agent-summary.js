const TELEMETRY_STALE_AFTER_MS = 30_000;

export function summarizeAgentActivity({ runs, devices, now = Date.now() }) {
  const readings = devices
    .map((device) => ({ device, reading: device.reading }))
    .filter(({ reading }) => reading);
  const reporting = readings.filter(({ reading }) => {
    const measuredAt = Date.parse(reading.measuredAt);
    const age = now - measuredAt;
    return Number.isFinite(measuredAt) && age >= 0 && age <= TELEMETRY_STALE_AFTER_MS;
  });
  const latestRun = runs[0] ?? null;
  const powerKw = reporting.reduce((total, { reading }) => total + reading.powerKw, 0);
  const energyKwh = reporting.reduce(
    (total, { reading }) => total + (reading.energyKwh ?? 0),
    0,
  );

  return {
    activeMeters: reporting.length,
    devicesWithReadings: readings.length,
    totalMeters: devices.length,
    livePowerKw: powerKw,
    reportedEnergyKwh: energyKwh,
    latestRun,
    agents: [
      {
        id: "monitor",
        name: "Telemetry Monitor",
        role: "Read-only device monitoring",
        status: reporting.length ? "Nominal" : "Standby",
        runs: `${readings.length} / ${devices.length} devices`,
        detail: reporting.length
          ? `${reporting.length} device(s) reported within the last 30 seconds.`
          : "No device has reported fresh telemetry in the last 30 seconds.",
        icon: "radar",
      },
      {
        id: "allocator",
        name: "Load Allocator",
        role: "On-demand priority policy",
        status: latestRun ? "Nominal" : "Standby",
        runs: `${runs.length} / 20 recent cycles`,
        detail: latestRun
          ? "Evaluates the configured priority policy when an operator runs a cycle."
          : "No saved allocation cycle exists for this operator yet.",
        icon: "grid",
      },
      {
        id: "efficiency",
        name: "Efficiency Analyst",
        role: "Read-only energy summary",
        status: reporting.length ? "Nominal" : "Standby",
        runs: `${reporting.length} live meters`,
        detail: reporting.length
          ? "Summarizes the latest live power and cumulative meter readings; no emissions estimate is implied."
          : "Waiting for fresh meter readings before calculating a live energy summary.",
        icon: "bolt",
      },
    ],
  };
}
