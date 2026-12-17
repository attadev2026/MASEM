import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import bcrypt from "bcryptjs";
import express from "express";
import { rateLimit } from "express-rate-limit";
import helmet from "helmet";

const SESSION_COOKIE = "masem_session";
const PASSWORD_RESET_DURATION_MS = 60 * 60 * 1000;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const CSP = {
  defaultSrc: ["'self'"],
  baseUri: ["'self'"],
  connectSrc: ["'self'"],
  fontSrc: ["'self'", "https://fonts.gstatic.com", "data:"],
  formAction: ["'self'"],
  frameAncestors: ["'none'"],
  imgSrc: ["'self'", "data:"],
  objectSrc: ["'none'"],
  scriptSrc: ["'self'"],
  styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
};

function hashToken(token) {
  return createHash("sha256").update(token).digest("hex");
}

function requestCookie(req) {
  const pair = req.headers.cookie
    ?.split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${SESSION_COOKIE}=`));
  const token = pair?.slice(SESSION_COOKIE.length + 1);
  return token && /^[A-Za-z0-9_-]{43}$/.test(token) ? token : null;
}

function writeSessionCookie(res, token, secureCookies) {
  res.setHeader(
    "Set-Cookie",
    `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Expires=Fri, 31 Dec 9999 23:59:59 GMT${secureCookies ? "; Secure" : ""}`,
  );
}

function clearSessionCookie(res, secureCookies) {
  res.setHeader(
    "Set-Cookie",
    `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secureCookies ? "; Secure" : ""}`,
  );
}

function publicUser(user) {
  return { id: String(user.id), name: user.display_name, email: user.email };
}

function validateSignup(body) {
  const name = typeof body?.name === "string" ? body.name.trim() : "";
  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = typeof body?.password === "string" ? body.password : "";

  if (name.length < 2 || name.length > 80) {
    return { error: "Name must be between 2 and 80 characters." };
  }
  if (email.length > 254 || !EMAIL_PATTERN.test(email)) {
    return { error: "Enter a valid email address." };
  }
  if (!validPassword(password)) {
    return { error: "Password must be at least 12 characters and no more than 72 UTF-8 bytes." };
  }
  if (body.simulationAcknowledged !== true) {
    return { error: "Confirm that MASEM is a simulation before creating an account." };
  }
  return { value: { name, email, password } };
}

function validPassword(password) {
  return Array.from(password).length >= 12 && Buffer.byteLength(password, "utf8") <= 72;
}

export function createApp({
  authStore,
  allocationStore,
  telemetryStore,
  telemetryIngestToken = process.env.TELEMETRY_INGEST_TOKEN,
  authRateLimit = 10,
  secureCookies = process.env.NODE_ENV === "production",
  sendPasswordReset,
  appBaseUrl = process.env.APP_BASE_URL || "http://127.0.0.1:8080",
  allowDevelopmentResetLink = process.env.NODE_ENV !== "production",
  frontendDirectory = resolve(process.cwd(), "../masem-frontend/dist"),
  logger = console,
} = {}) {
  if (!authStore) {
    throw new Error("An authentication store is required to create the MASEM API.");
  }
  if (!allocationStore) {
    throw new Error("An allocation store is required to create the MASEM API.");
  }
  if (!telemetryStore) {
    throw new Error("A telemetry store is required to create the MASEM API.");
  }

  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", process.env.NODE_ENV === "production" ? 1 : false);
  app.use(helmet({
    contentSecurityPolicy: { directives: CSP },
    hsts: secureCookies ? undefined : false,
    referrerPolicy: { policy: "no-referrer" },
  }));
  app.use(express.json({ limit: "16kb", strict: true }));
  const createAuthLimiter = () => rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: authRateLimit,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: "Too many authentication attempts. Try again later." },
  });
  app.use("/api/auth/login", createAuthLimiter());
  app.use("/api/auth/signup", createAuthLimiter());
  app.use("/api/auth/password-reset", createAuthLimiter());
  app.use("/api/allocation-runs", rateLimit({
    windowMs: 60 * 1000,
    limit: 60,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: "Too many allocation requests. Try again shortly." },
  }));
  app.use("/api/telemetry", rateLimit({
    windowMs: 60 * 1000,
    limit: 120,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: "Telemetry ingestion limit exceeded." },
  }));

  app.get("/api/health", async (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const status = {
      authentication: "implemented",
      telemetryIngestion: telemetryIngestToken?.length >= 32 ? "configured" : "not configured",
      passwordResetEmail: sendPasswordReset ? "configured" : "not configured",
    };
    try {
      await authStore.healthCheck();
      res.json({ status: "ok", database: "connected", ...status });
    } catch (error) {
      logger.error("Health check failed:", error);
      res.status(503).json({ status: "unavailable", database: "disconnected", ...status });
    }
  });

  app.post("/api/auth/signup", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const validation = validateSignup(req.body);
    if (validation.error) return res.status(400).json({ error: validation.error });

    const { name, email, password } = validation.value;
    const passwordHash = await bcrypt.hash(password, 12);
    const user = await authStore.createUser({ name, email, passwordHash });
    if (!user) return res.status(409).json({ error: "An account with this email already exists." });

    const token = randomBytes(32).toString("base64url");
    await authStore.createSession(hashToken(token), user.id, null);
    writeSessionCookie(res, token, secureCookies);
    return res.status(201).json({ user: publicUser(user) });
  });

  app.post("/api/auth/login", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
    const password = typeof req.body?.password === "string" ? req.body.password : "";
    if (!EMAIL_PATTERN.test(email) || !password || Buffer.byteLength(password, "utf8") > 72) {
      return res.status(400).json({ error: "Enter a valid email and password." });
    }

    const user = await authStore.findUserByEmail(email);
    if (!user || !(await bcrypt.compare(password, user.password_hash))) {
      return res.status(401).json({ error: "Email or password is incorrect." });
    }

    const token = randomBytes(32).toString("base64url");
    await authStore.createSession(hashToken(token), user.id, null);
    writeSessionCookie(res, token, secureCookies);
    return res.json({ user: publicUser(user) });
  });

  app.post("/api/auth/password-reset/request", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
    if (email.length > 254 || !EMAIL_PATTERN.test(email)) {
      return res.status(400).json({ error: "Enter a valid email address." });
    }

    const accepted = { message: "If an account exists for that email, password-reset instructions have been sent." };
    if (!sendPasswordReset && !allowDevelopmentResetLink) {
      return res.status(503).json({ error: "Password-reset email is not configured. Configure SMTP to enable account recovery." });
    }
    const user = await authStore.findUserByEmail(email);
    if (!user) return res.status(202).json(accepted);

    const token = randomBytes(32).toString("base64url");
    const tokenHash = hashToken(token);
    await authStore.createPasswordReset(
      tokenHash,
      user.id,
      new Date(Date.now() + PASSWORD_RESET_DURATION_MS),
    );
    const resetUrl = new URL("/", appBaseUrl);
    resetUrl.searchParams.set("reset", token);
    try {
      if (sendPasswordReset) {
        await sendPasswordReset({ email: user.email, name: user.display_name, resetUrl: resetUrl.toString() });
      } else {
        accepted.resetUrl = resetUrl.toString();
      }
    } catch (error) {
      await authStore.deletePasswordReset(tokenHash);
      logger.error("Password-reset email delivery failed:", error);
      return res.status(503).json({ error: "Could not send the password-reset email. Check SMTP configuration and try again." });
    }
    return res.status(202).json(accepted);
  });

  app.post("/api/auth/password-reset/confirm", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const token = typeof req.body?.token === "string" ? req.body.token : "";
    const password = typeof req.body?.password === "string" ? req.body.password : "";
    if (!/^[A-Za-z0-9_-]{43}$/.test(token)) {
      return res.status(400).json({ error: "This password-reset link is invalid or has expired." });
    }
    if (!validPassword(password)) {
      return res.status(400).json({ error: "Password must be at least 12 characters and no more than 72 UTF-8 bytes." });
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const updated = await authStore.resetPassword(hashToken(token), passwordHash);
    if (!updated) return res.status(400).json({ error: "This password-reset link is invalid or has expired." });
    clearSessionCookie(res, secureCookies);
    return res.json({ message: "Your password was reset. Sign in with your new password." });
  });

  app.post("/api/auth/logout", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const token = requestCookie(req);
    if (token) await authStore.deleteSession(hashToken(token));
    clearSessionCookie(res, secureCookies);
    return res.status(204).end();
  });

  app.get("/api/auth/me", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const token = requestCookie(req);
    if (!token) return res.status(401).json({ error: "Sign in to continue." });
    const user = await authStore.findSessionUser(hashToken(token));
    if (!user) {
      clearSessionCookie(res, secureCookies);
      return res.status(401).json({ error: "This session is no longer valid. Sign in again." });
    }
    writeSessionCookie(res, token, secureCookies);
    return res.json({ user: publicUser(user) });
  });

  app.get("/api/allocation-runs", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const token = requestCookie(req);
    if (!token) return res.status(401).json({ error: "Sign in to continue." });
    const user = await authStore.findSessionUser(hashToken(token));
    if (!user) return res.status(401).json({ error: "This session is no longer valid. Sign in again." });
    const runs = await allocationStore.listRuns(user.id, 20);
    return res.json({ runs });
  });

  app.post("/api/allocation-runs", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const token = requestCookie(req);
    if (!token) return res.status(401).json({ error: "Sign in to continue." });
    const user = await authStore.findSessionUser(hashToken(token));
    if (!user) return res.status(401).json({ error: "This session is no longer valid. Sign in again." });

    const { capacityKw, enabledLoadNames } = req.body ?? {};
    if (
      typeof capacityKw !== "number" ||
      !Number.isFinite(capacityKw) ||
      capacityKw <= 0 ||
      capacityKw > 1000 ||
      !Array.isArray(enabledLoadNames) ||
      enabledLoadNames.length > 100 ||
      enabledLoadNames.some((name) => typeof name !== "string") ||
      new Set(enabledLoadNames).size !== enabledLoadNames.length
    ) {
      return res.status(400).json({ error: "Provide a positive capacity and a unique list of enabled load names." });
    }

    const run = await allocationStore.createRun({
      operatorId: user.id,
      capacityKw,
      enabledLoadNames,
    });
    if (!run) return res.status(400).json({ error: "The enabled load list contains unknown loads." });
    return res.status(201).json({ run });
  });

  app.post("/api/telemetry", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const authorization = req.get("authorization") || "";
    const token = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
    if (!telemetryIngestToken || telemetryIngestToken.length < 32) {
      return res.status(503).json({ error: "Telemetry ingestion is not configured. Set a 32-character or longer TELEMETRY_INGEST_TOKEN." });
    }
    const supplied = Buffer.from(token);
    const expected = Buffer.from(telemetryIngestToken);
    if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
      return res.status(401).json({ error: "Telemetry credentials are invalid." });
    }

    const body = req.body ?? {};
    const optionalNumberLimits = { voltageV: 999999.99, currentA: 99999.999, energyKwh: 999999999.999 };
    const validOptionalNumbers = Object.entries(optionalNumberLimits).every(([key, maximum]) =>
      body[key] === null || body[key] === undefined ||
      (typeof body[key] === "number" && Number.isFinite(body[key]) && body[key] >= 0 && body[key] <= maximum),
    );
    const measuredAt = typeof body.measuredAt === "string" ? new Date(body.measuredAt) : null;
    if (
      typeof body.siteSlug !== "string" ||
      !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(body.siteSlug) ||
      typeof body.deviceId !== "string" ||
      !/^[A-Za-z0-9_-]{1,64}$/.test(body.deviceId) ||
      typeof body.measuredAt !== "string" ||
      !/(?:Z|[+-]\d{2}:\d{2})$/i.test(body.measuredAt) ||
      !measuredAt || Number.isNaN(measuredAt.getTime()) ||
      typeof body.powerKw !== "number" || !Number.isFinite(body.powerKw) || body.powerKw < 0 || body.powerKw > 9999999.999 ||
      !validOptionalNumbers ||
      !["valid", "estimated"].includes(body.quality)
    ) {
      return res.status(400).json({ error: "Telemetry payload has invalid site, device, timestamp, measurements, or quality." });
    }

    const reading = await telemetryStore.saveReading({
      siteSlug: body.siteSlug,
      deviceId: body.deviceId,
      measuredAt,
      voltageV: body.voltageV ?? null,
      currentA: body.currentA ?? null,
      powerKw: body.powerKw,
      energyKwh: body.energyKwh ?? null,
      quality: body.quality,
    });
    if (!reading) return res.status(404).json({ error: "No registered device matches this site and device ID." });
    return res.status(201).json({ reading: { id: String(reading.id), measuredAt: reading.measured_at } });
  });

  app.get("/api/telemetry/latest", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const token = requestCookie(req);
    if (!token) return res.status(401).json({ error: "Sign in to continue." });
    const user = await authStore.findSessionUser(hashToken(token));
    if (!user) return res.status(401).json({ error: "This session is no longer valid. Sign in again." });
    return res.json({ devices: await telemetryStore.latestReadings() });
  });

  app.use("/api", (_req, res) => res.status(404).json({ error: "API route not found." }));

  if (existsSync(frontendDirectory)) {
    app.use(express.static(frontendDirectory, { index: false, maxAge: "1h" }));
    app.get(/.*/, (_req, res) => res.sendFile(resolve(frontendDirectory, "index.html")));
  }

  app.use((error, _req, res, next) => {
    if (res.headersSent) return next(error);
    if (error.type === "entity.parse.failed") {
      return res.status(400).json({ error: "Request body must contain valid JSON." });
    }
    if (error.type === "entity.too.large") {
      return res.status(413).json({ error: "Request body is too large." });
    }
    logger.error("Unhandled API error:", error);
    return res.status(500).json({ error: "An unexpected server error occurred." });
  });

  return app;
}
