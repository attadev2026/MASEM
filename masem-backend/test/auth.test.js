import assert from "node:assert/strict";
import { once } from "node:events";
import { after, before, test } from "node:test";
import { createApp } from "../src/app.js";

function createMemoryStore() {
  const users = new Map();
  const sessions = new Map();
  const resetTokens = new Map();
  let nextId = 1;
  return {
    async findUserByEmail(email) {
      return users.get(email) ?? null;
    },
    async createUser({ name, email, passwordHash }) {
      if (users.has(email)) return null;
      const user = { id: String(nextId++), display_name: name, email, password_hash: passwordHash };
      users.set(email, user);
      return user;
    },
    async createSession(tokenHash, operatorId, expiresAt) {
      sessions.set(tokenHash, { operatorId, expiresAt });
    },
    async findSessionUser(tokenHash) {
      const session = sessions.get(tokenHash);
      if (!session || (session.expiresAt && session.expiresAt <= new Date())) return null;
      const user = [...users.values()].find((item) => item.id === session.operatorId);
      return user ? { id: user.id, display_name: user.display_name, email: user.email } : null;
    },
    async deleteSession(tokenHash) {
      sessions.delete(tokenHash);
    },
    async createPasswordReset(tokenHash, operatorId, expiresAt) {
      resetTokens.set(tokenHash, { operatorId, expiresAt });
    },
    async deletePasswordReset(tokenHash) {
      resetTokens.delete(tokenHash);
    },
    async resetPassword(tokenHash, passwordHash) {
      const reset = resetTokens.get(tokenHash);
      if (!reset || reset.expiresAt <= new Date()) return false;
      const user = [...users.values()].find((item) => item.id === reset.operatorId);
      if (!user) return false;
      user.password_hash = passwordHash;
      for (const [hash, session] of sessions) {
        if (session.operatorId === reset.operatorId) sessions.delete(hash);
      }
      for (const [hash, item] of resetTokens) {
        if (item.operatorId === reset.operatorId) resetTokens.delete(hash);
      }
      return true;
    },
    async healthCheck() {},
  };
}

function createMemoryAllocationStore() {
  const runs = [];
  const knownLoads = new Set(["Water pumps", "Cold storage", "HVAC systems", "Lighting", "EV charging"]);
  return {
    async createRun(input) {
      if (input.enabledLoadNames.some((name) => !knownLoads.has(name))) return null;
      const run = {
        id: String(runs.length + 1),
        createdAt: new Date().toISOString(),
        site: "North Campus",
        capacityKw: input.capacityKw,
        requestedKw: 3.89,
        allocatedKw: Math.min(input.capacityKw, 3.89),
        curtailedKw: Math.max(0, 3.89 - input.capacityKw),
        policyVersion: "priority-v1",
        items: [],
      };
      runs.unshift({ operatorId: input.operatorId, ...run });
      return run;
    },
    async listRuns(operatorId) {
      return runs
        .filter((run) => run.operatorId === operatorId)
        .map(({ operatorId: _operatorId, ...run }) => run);
    },
  };
}

function createMemoryTelemetryStore() {
  const readings = [];
  const deviceIds = new Set(["GW-NORTH-019", "NODE-7F2A", "GW-DELTA-004", "GW-SIGMA-008", "NODE-3C11"]);
  return {
    async saveReading(reading) {
      if (reading.siteSlug !== "north-campus" || !deviceIds.has(reading.deviceId)) return null;
      const saved = { id: String(readings.length + 1), measured_at: reading.measuredAt };
      readings.push({ ...reading, ...saved });
      return saved;
    },
    async latestReadings() {
      return [...readings].reverse().map((reading) => ({
        deviceId: reading.deviceId,
        reading: {
          measuredAt: reading.measured_at,
          voltageV: reading.voltageV,
          currentA: reading.currentA,
          powerKw: reading.powerKw,
          energyKwh: reading.energyKwh,
          quality: reading.quality,
        },
      }));
    },
  };
}

let server;
let baseUrl;
const sentResetEmails = [];
const telemetryStore = createMemoryTelemetryStore();

before(async () => {
  const app = createApp({
    authStore: createMemoryStore(),
    allocationStore: createMemoryAllocationStore(),
    telemetryStore,
    telemetryIngestToken: "local-test-ingest-token-0123456789",
    authRateLimit: 100,
    secureCookies: false,
    sendPasswordReset: async (message) => sentResetEmails.push(message),
    appBaseUrl: "https://masem.example.test",
    frontendDirectory: "test/no-static-assets",
    logger: { error() {} },
  });
  server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (server) await new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  });
});

test("signup stores a password hash and returns a secure HttpOnly session cookie", async () => {
  const response = await fetch(`${baseUrl}/api/auth/signup`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: "Demo Operator", email: "  DEMO@example.com ", password: "EnergySecure!123", simulationAcknowledged: true }),
  });
  const body = await response.json();
  const cookie = response.headers.get("set-cookie");

  assert.equal(response.status, 201);
  assert.deepEqual(body.user, { id: "1", name: "Demo Operator", email: "demo@example.com" });
  assert.doesNotMatch(JSON.stringify(body), /password_hash|EnergySecure/);
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /SameSite=Lax/);
  assert.match(cookie, /Expires=Fri, 31 Dec 9999 23:59:59 GMT/);
  assert.doesNotMatch(cookie, /Max-Age=/);
});

test("signup validates fields and rejects a duplicate normalized email", async () => {
  const invalid = await fetch(`${baseUrl}/api/auth/signup`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: "A", email: "bad-email", password: "short" }),
  });
  assert.equal(invalid.status, 400);

  const duplicate = await fetch(`${baseUrl}/api/auth/signup`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: "Another Operator", email: "demo@example.com", password: "EnergySecure!123", simulationAcknowledged: true }),
  });
  assert.equal(duplicate.status, 409);

  const missingAcknowledgement = await fetch(`${baseUrl}/api/auth/signup`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: "Operator Two", email: "two@example.com", password: "EnergySecure!456" }),
  });
  assert.equal(missingAcknowledgement.status, 400);
});

test("login creates a session and /me returns only the account profile", async () => {
  const response = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "DEMO@example.com", password: "EnergySecure!123" }),
  });
  const cookie = response.headers.get("set-cookie");
  assert.equal(response.status, 200);
  assert.match(cookie, /HttpOnly/);

  const profile = await fetch(`${baseUrl}/api/auth/me`, { headers: { Cookie: cookie.split(";")[0] } });
  assert.equal(profile.status, 200);
  assert.match(profile.headers.get("set-cookie"), /Expires=Fri, 31 Dec 9999 23:59:59 GMT/);
  assert.deepEqual(await profile.json(), { user: { id: "1", name: "Demo Operator", email: "demo@example.com" } });
});

test("allocation runs require a session and are persisted per operator", async () => {
  const anonymous = await fetch(`${baseUrl}/api/allocation-runs`);
  assert.equal(anonymous.status, 401);

  const login = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "demo@example.com", password: "EnergySecure!123" }),
  });
  const cookie = login.headers.get("set-cookie").split(";")[0];
  const invalid = await fetch(`${baseUrl}/api/allocation-runs`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify({ capacityKw: 4.2, enabledLoadNames: ["unregistered"] }),
  });
  assert.equal(invalid.status, 400);

  const create = await fetch(`${baseUrl}/api/allocation-runs`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify({ capacityKw: 3, enabledLoadNames: ["Water pumps", "HVAC systems"] }),
  });
  const created = await create.json();
  assert.equal(create.status, 201);
  assert.equal(created.run.capacityKw, 3);

  const history = await fetch(`${baseUrl}/api/allocation-runs`, { headers: { Cookie: cookie } });
  const historyBody = await history.json();
  assert.equal(history.status, 200);
  assert.equal(historyBody.runs.length, 1);
  assert.equal(historyBody.runs[0].id, created.run.id);
  assert.equal(Object.hasOwn(historyBody.runs[0], "operatorId"), false);
});

test("telemetry ingestion requires a token, validates readings, and serves latest data to operators", async () => {
  const noToken = await fetch(`${baseUrl}/api/telemetry`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({}),
  });
  assert.equal(noToken.status, 401);

  const headers = {
    "Content-Type": "application/json",
    Authorization: "Bearer local-test-ingest-token-0123456789",
  };
  const invalid = await fetch(`${baseUrl}/api/telemetry`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      siteSlug: "north-campus",
      deviceId: "GW-NORTH-019",
      measuredAt: new Date().toISOString(),
      powerKw: -1,
      quality: "valid",
    }),
  });
  assert.equal(invalid.status, 400);

  for (const [field, value] of [
    ["powerKw", 10000000],
    ["voltageV", 1000000],
    ["currentA", 100000],
    ["energyKwh", 1000000000],
  ]) {
    const outOfRange = await fetch(`${baseUrl}/api/telemetry`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        siteSlug: "north-campus",
        deviceId: "GW-NORTH-019",
        measuredAt: new Date().toISOString(),
        powerKw: 0.1,
        quality: "valid",
        [field]: value,
      }),
    });
    assert.equal(outOfRange.status, 400, `${field} above its database limit should be rejected`);
  }

  const timezoneLess = await fetch(`${baseUrl}/api/telemetry`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      siteSlug: "north-campus",
      deviceId: "GW-NORTH-019",
      measuredAt: "2026-12-13T10:00:00",
      powerKw: 0.1,
      quality: "valid",
    }),
  });
  assert.equal(timezoneLess.status, 400);

  const unknownDevice = await fetch(`${baseUrl}/api/telemetry`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      siteSlug: "north-campus",
      deviceId: "unregistered-device",
      measuredAt: new Date().toISOString(),
      voltageV: 230,
      currentA: 1.2,
      powerKw: 0.276,
      energyKwh: 12.5,
      quality: "valid",
    }),
  });
  assert.equal(unknownDevice.status, 404);

  const saved = await fetch(`${baseUrl}/api/telemetry`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      siteSlug: "north-campus",
      deviceId: "GW-NORTH-019",
      measuredAt: "2026-12-13T10:00:00.000Z",
      voltageV: 230,
      currentA: 1.2,
      powerKw: 0.276,
      energyKwh: 12.5,
      quality: "valid",
    }),
  });
  assert.equal(saved.status, 201);

  const login = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "demo@example.com", password: "EnergySecure!123" }),
  });
  const cookie = login.headers.get("set-cookie").split(";")[0];
  const latest = await fetch(`${baseUrl}/api/telemetry/latest`, { headers: { Cookie: cookie } });
  const latestBody = await latest.json();
  assert.equal(latest.status, 200);
  assert.equal(latestBody.devices[0].deviceId, "GW-NORTH-019");
  assert.equal(latestBody.devices[0].reading.powerKw, 0.276);
});

test("invalid credentials and missing sessions are rejected", async () => {
  const invalidLogin = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "demo@example.com", password: "WrongPassword!123" }),
  });
  const missingSession = await fetch(`${baseUrl}/api/auth/me`);

  assert.equal(invalidLogin.status, 401);
  assert.deepEqual(await invalidLogin.json(), { error: "Email or password is incorrect." });
  assert.equal(missingSession.status, 401);
});

test("logout revokes the session and expires the cookie", async () => {
  const login = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "demo@example.com", password: "EnergySecure!123" }),
  });
  const cookie = login.headers.get("set-cookie").split(";")[0];
  const logout = await fetch(`${baseUrl}/api/auth/logout`, { method: "POST", headers: { Cookie: cookie } });
  const profile = await fetch(`${baseUrl}/api/auth/me`, { headers: { Cookie: cookie } });

  assert.equal(logout.status, 204);
  assert.match(logout.headers.get("set-cookie"), /Max-Age=0/);
  assert.equal(profile.status, 401);
});

test("password reset emails a one-time link, changes the password, and revokes sessions", async () => {
  const oldLogin = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "demo@example.com", password: "EnergySecure!123" }),
  });
  const oldCookie = oldLogin.headers.get("set-cookie").split(";")[0];
  const sentBefore = sentResetEmails.length;
  const request = await fetch(`${baseUrl}/api/auth/password-reset/request`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "DEMO@example.com" }),
  });
  const requestBody = await request.json();
  assert.equal(request.status, 202);
  assert.equal(sentResetEmails.length, sentBefore + 1);
  assert.doesNotMatch(JSON.stringify(requestBody), /reset=/);
  assert.match(sentResetEmails.at(-1).resetUrl, /^https:\/\/masem\.example\.test\/\?reset=/);

  const unknownAccount = await fetch(`${baseUrl}/api/auth/password-reset/request`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "missing@example.com" }),
  });
  assert.equal(unknownAccount.status, 202);
  assert.deepEqual(await unknownAccount.json(), requestBody);
  assert.equal(sentResetEmails.length, sentBefore + 1);

  const token = new URL(sentResetEmails.at(-1).resetUrl).searchParams.get("reset");
  const reset = await fetch(`${baseUrl}/api/auth/password-reset/confirm`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token, password: "NewEnergySecure!456" }),
  });
  assert.equal(reset.status, 200);
  assert.match(reset.headers.get("set-cookie"), /Max-Age=0/);

  const oldSession = await fetch(`${baseUrl}/api/auth/me`, { headers: { Cookie: oldCookie } });
  const oldPasswordLogin = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "demo@example.com", password: "EnergySecure!123" }),
  });
  const newPasswordLogin = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "demo@example.com", password: "NewEnergySecure!456" }),
  });
  const reusedLink = await fetch(`${baseUrl}/api/auth/password-reset/confirm`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token, password: "AnotherEnergySecure!789" }),
  });
  assert.equal(oldSession.status, 401);
  assert.equal(oldPasswordLogin.status, 401);
  assert.equal(newPasswordLogin.status, 200);
  assert.equal(reusedLink.status, 400);
});

test("unconfigured production reset service does not reveal whether an account exists", async () => {
  const store = createMemoryStore();
  await store.createUser({
    name: "Existing Operator",
    email: "existing@example.com",
    passwordHash: "unused-test-hash",
  });
  const app = createApp({
    authStore: store,
    allocationStore: createMemoryAllocationStore(),
    telemetryStore: createMemoryTelemetryStore(),
    secureCookies: true,
    allowDevelopmentResetLink: false,
    frontendDirectory: "test/no-static-assets",
    logger: { error() {} },
  });
  const unconfiguredServer = app.listen(0, "127.0.0.1");
  await once(unconfiguredServer, "listening");
  const url = `http://127.0.0.1:${unconfiguredServer.address().port}/api/auth/password-reset/request`;

  try {
    const request = (email) => fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email }),
    });
    const [existing, missing] = await Promise.all([
      request("existing@example.com"),
      request("missing@example.com"),
    ]);
    assert.equal(existing.status, 503);
    assert.equal(missing.status, 503);
    assert.deepEqual(await existing.json(), await missing.json());
  } finally {
    await new Promise((resolve, reject) => {
      unconfiguredServer.close((error) => error ? reject(error) : resolve());
    });
  }
});

test("local development exposes a reset link when SMTP is not configured", async () => {
  const store = createMemoryStore();
  await store.createUser({
    name: "Local Operator",
    email: "local@example.com",
    passwordHash: "old-test-hash",
  });
  const app = createApp({
    authStore: store,
    allocationStore: createMemoryAllocationStore(),
    telemetryStore: createMemoryTelemetryStore(),
    allowDevelopmentResetLink: true,
    appBaseUrl: "http://127.0.0.1:8080",
    frontendDirectory: "test/no-static-assets",
    logger: { error() {} },
  });
  const localServer = app.listen(0, "127.0.0.1");
  await once(localServer, "listening");
  const url = `http://127.0.0.1:${localServer.address().port}/api/auth/password-reset/request`;

  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "local@example.com" }),
    });
    const body = await response.json();
    assert.equal(response.status, 202);
    assert.match(body.resetUrl, /^http:\/\/127\.0\.0\.1:8080\/\?reset=/);
  } finally {
    await new Promise((resolve, reject) => {
      localServer.close((error) => error ? reject(error) : resolve());
    });
  }
});

test("health endpoint reports database availability and malformed JSON is a client error", async () => {
  const health = await fetch(`${baseUrl}/api/health`);
  const malformed = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{invalid",
  });

  assert.deepEqual(await health.json(), {
    status: "ok",
    database: "connected",
    authentication: "implemented",
    telemetryIngestion: "configured",
    passwordResetEmail: "configured",
  });
  assert.equal(malformed.status, 400);
});

test("authentication routes enforce the configured rate limit", async () => {
  const app = createApp({
    authStore: createMemoryStore(),
    allocationStore: createMemoryAllocationStore(),
    telemetryStore: createMemoryTelemetryStore(),
    authRateLimit: 2,
    secureCookies: false,
    frontendDirectory: "test/no-static-assets",
    logger: { error() {} },
  });
  const limitedServer = app.listen(0, "127.0.0.1");
  await once(limitedServer, "listening");
  const limitedUrl = `http://127.0.0.1:${limitedServer.address().port}`;

  try {
    for (let index = 0; index < 5; index += 1) {
      const session = await fetch(`${limitedUrl}/api/auth/me`);
      assert.equal(session.status, 401);
    }

    const statuses = [];
    for (let index = 0; index < 3; index += 1) {
      const response = await fetch(`${limitedUrl}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "not-an-email", password: "" }),
      });
      statuses.push(response.status);
    }
    assert.deepEqual(statuses, [400, 400, 429]);

    const signup = (email) => fetch(`${limitedUrl}/api/auth/signup`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Limit Test",
        email,
        password: "EnergySecure!123",
        simulationAcknowledged: true,
      }),
    });
    assert.equal((await signup("limit@example.com")).status, 201);
    assert.equal((await signup("limit@example.com")).status, 409);
    assert.equal((await signup("limit-two@example.com")).status, 429);
  } finally {
    await new Promise((resolve, reject) => {
      limitedServer.close((error) => error ? reject(error) : resolve());
    });
  }
});
