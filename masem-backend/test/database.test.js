import assert from "node:assert/strict";
import { test } from "node:test";
import { Pool } from "pg";
import { createAllocationStore } from "../src/allocation-store.js";
import { createAuthStore } from "../src/auth-store.js";
import { runMigrations } from "../src/database.js";
import { createTelemetryStore } from "../src/telemetry-store.js";

test("PostgreSQL migrations initialize auth, allocation persistence, and device telemetry", {
  skip: !process.env.TEST_DATABASE_URL,
}, async () => {
  const pool = new Pool({ connectionString: process.env.TEST_DATABASE_URL });
  try {
    await Promise.all([runMigrations(pool), runMigrations(pool)]);
    await runMigrations(pool);

    const migrations = await pool.query(
      "SELECT name FROM masem_schema_migrations ORDER BY name",
    );
    const sites = await pool.query("SELECT name FROM sites WHERE name = $1", ["North Campus"]);
    const loads = await pool.query(
      `SELECT count(*)::int AS count
       FROM energy_loads AS load
       JOIN sites AS site ON site.id = load.site_id
       WHERE site.name = $1`,
      ["North Campus"],
    );
    const authTables = await pool.query(
      `SELECT count(*)::int AS count
       FROM information_schema.tables
       WHERE table_schema = 'public'
         AND table_name IN ('operator_accounts', 'operator_sessions')`,
    );
    const resetTable = await pool.query(
      `SELECT count(*)::int AS count
       FROM information_schema.tables
       WHERE table_schema = 'public'
         AND table_name = 'operator_password_resets'`,
    );
    const sessionExpiry = await pool.query(
      `SELECT is_nullable FROM information_schema.columns
       WHERE table_schema = 'public'
         AND table_name = 'operator_sessions'
         AND column_name = 'expires_at'`,
    );

    assert.deepEqual(migrations.rows.map((row) => row.name), [
      "001_initial_schema.sql",
      "002_authentication.sql",
      "003_persistent_sessions_password_resets.sql",
      "004_allocation_run_ownership.sql",
      "005_read_only_device_telemetry.sql",
    ]);
    assert.equal(sites.rowCount, 1);
    assert.equal(loads.rows[0].count, 5);
    assert.equal(authTables.rows[0].count, 2);
    assert.equal(resetTable.rows[0].count, 1);
    assert.equal(sessionExpiry.rows[0].is_nullable, "YES");

    const authStore = createAuthStore(pool);
    const account = await authStore.createUser({
      name: "Migration Test",
      email: `migration-${Date.now()}@example.test`,
      passwordHash: "old-hash",
    });
    const sessionHash = "a".repeat(64);
    const resetHash = "b".repeat(64);
    await authStore.createSession(sessionHash, account.id, null);
    assert.equal((await authStore.findSessionUser(sessionHash)).id, String(account.id));
    await authStore.createPasswordReset(resetHash, account.id, new Date(Date.now() + 60_000));
    assert.equal(await authStore.resetPassword(resetHash, "new-hash"), true);
    assert.equal(await authStore.findSessionUser(sessionHash), null);
    const updatedPassword = await pool.query(
      "SELECT password_hash FROM operator_accounts WHERE id = $1",
      [account.id],
    );
    assert.equal(updatedPassword.rows[0].password_hash, "new-hash");

    const allocationStore = createAllocationStore(pool);
    const run = await allocationStore.createRun({
      operatorId: account.id,
      capacityKw: 3,
      enabledLoadNames: ["Water pumps", "Cold storage", "HVAC systems", "Lighting"],
    });
    assert.equal(run.site, "North Campus");
    assert.equal(run.capacityKw, 3);
    assert.equal(run.allocatedKw, 3);
    assert.ok(Math.abs(run.curtailedKw - 0.89) < 1e-9);
    assert.equal(run.items.find((item) => item.load === "EV charging").outcome, "disabled");
    const runs = await allocationStore.listRuns(account.id);
    assert.equal(runs.length, 1);
    assert.equal(runs[0].id, run.id);
    const persistedItems = await pool.query(
      "SELECT count(*)::int AS count FROM allocation_items WHERE run_id = $1",
      [run.id],
    );
    assert.equal(persistedItems.rows[0].count, 5);

    const telemetryStore = createTelemetryStore(pool);
    const reading = await telemetryStore.saveReading({
      siteSlug: "north-campus",
      deviceId: "GW-NORTH-019",
      measuredAt: new Date("2026-12-13T10:00:00Z"),
      voltageV: 230,
      currentA: 1.2,
      powerKw: 0.276,
      energyKwh: 12.5,
      quality: "valid",
    });
    assert.ok(reading);
    const latestReadings = await telemetryStore.latestReadings();
    const latest = latestReadings.find((item) => item.deviceId === "GW-NORTH-019");
    assert.equal(latest.reading.powerKw, 0.276);
    assert.equal(latest.reading.quality, "valid");
  } finally {
    await pool.end();
  }
});
