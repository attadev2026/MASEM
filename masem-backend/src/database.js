import { readdir, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Pool } from "pg";

const moduleDirectory = dirname(fileURLToPath(import.meta.url));
export const migrationsDirectory = join(moduleDirectory, "..", "database", "migrations");

export function createPool(env = process.env) {
  if (!env.DATABASE_URL && !env.PGHOST) {
    throw new Error("DATABASE_URL or PGHOST is required to start the MASEM API.");
  }
  return new Pool({
    ...(env.DATABASE_URL
      ? { connectionString: env.DATABASE_URL }
      : {
        host: env.PGHOST,
        port: Number(env.PGPORT || 5432),
        database: env.PGDATABASE,
        user: env.PGUSER,
        password: env.PGPASSWORD,
      }),
    ssl: env.DATABASE_SSL === "true" ? { rejectUnauthorized: true } : undefined,
    max: Number(env.DATABASE_POOL_SIZE || 10),
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 5000,
  });
}

export async function runMigrations(pool, directory = migrationsDirectory) {
  const setupClient = await pool.connect();
  try {
    await setupClient.query("BEGIN");
    await setupClient.query("SELECT pg_advisory_xact_lock($1)", [174982401]);
    await setupClient.query(`
      CREATE TABLE IF NOT EXISTS masem_schema_migrations (
        name TEXT PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `);
    await setupClient.query("COMMIT");
  } catch (error) {
    await setupClient.query("ROLLBACK");
    throw new Error("Could not initialize the migration registry.", { cause: error });
  } finally {
    setupClient.release();
  }

  const migrationNames = (await readdir(directory))
    .filter((name) => /^\d+_[\w-]+\.sql$/.test(name))
    .sort();

  for (const name of migrationNames) {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("SELECT pg_advisory_xact_lock($1)", [174982401]);
      const applied = await client.query(
        "SELECT 1 FROM masem_schema_migrations WHERE name = $1",
        [name],
      );
      if (applied.rowCount === 0) {
        const sql = await readFile(join(directory, name), "utf8");
        await client.query(sql);
        await client.query(
          "INSERT INTO masem_schema_migrations (name) VALUES ($1)",
          [name],
        );
      }
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw new Error(`Database migration failed (${name}).`, { cause: error });
    } finally {
      client.release();
    }
  }
}
