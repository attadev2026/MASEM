import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { createApp } from "./app.js";
import { createAllocationStore } from "./allocation-store.js";
import { createAuthStore } from "./auth-store.js";
import { createPool, runMigrations } from "./database.js";
import { createPasswordResetMailer } from "./password-reset-mailer.js";
import { createTelemetryStore } from "./telemetry-store.js";

const backendDirectory = resolve(dirname(fileURLToPath(import.meta.url)), "..");
dotenv.config({ path: resolve(backendDirectory, ".env") });

const pool = createPool();
const authStore = createAuthStore(pool);
const allocationStore = createAllocationStore(pool);
const telemetryStore = createTelemetryStore(pool);
const sendPasswordReset = createPasswordResetMailer();
const frontendDirectory = resolve(backendDirectory, "../masem-frontend/dist");
const port = Number(process.env.PORT || 8081);

try {
  await runMigrations(pool);
  const app = createApp({
    authStore,
    allocationStore,
    telemetryStore,
    secureCookies: process.env.NODE_ENV === "production",
    sendPasswordReset,
    appBaseUrl: process.env.APP_BASE_URL || "http://127.0.0.1:8080",
    allowDevelopmentResetLink: process.env.NODE_ENV !== "production" || process.env.ALLOW_DEV_RESET_LINK === "true",
    frontendDirectory,
  });
  const host = process.env.NODE_ENV === "production" ? "0.0.0.0" : "127.0.0.1";
  const server = app.listen(port, host, () => {
    console.info(`MASEM API listening on port ${port}.`);
  });

  for (const signal of ["SIGINT", "SIGTERM"]) {
    process.once(signal, () => {
      server.close(async (error) => {
        if (error) console.error("HTTP server shutdown failed:", error);
        try {
          await pool.end();
        } catch (poolError) {
          console.error("Database pool shutdown failed:", poolError);
          process.exitCode = 1;
        }
      });
    });
  }
} catch (error) {
  console.error("MASEM API startup failed:", error);
  await pool.end();
  process.exitCode = 1;
}
