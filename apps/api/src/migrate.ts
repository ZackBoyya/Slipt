import fs from "node:fs";
import path from "node:path";
import { pool } from "./db";

const MIGRATION_ADVISORY_LOCK_KEY = 72819401;

export async function runMigrations(): Promise<string[]> {
  const migrationsDir = path.resolve(__dirname, "..", "migrations");
  if (!fs.existsSync(migrationsDir)) {
    throw new Error(`Migrations directory not found: ${migrationsDir}`);
  }

  const migrationFiles = fs
    .readdirSync(migrationsDir)
    .filter((file) => file.endsWith(".sql"))
    .sort((a, b) => a.localeCompare(b));

  const client = await pool.connect();
  const appliedNow: string[] = [];

  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock($1)", [
      MIGRATION_ADVISORY_LOCK_KEY,
    ]);

    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        filename TEXT PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    const existingResult = await client.query<{ filename: string }>(
      "SELECT filename FROM schema_migrations"
    );
    const appliedSet = new Set(existingResult.rows.map((row) => row.filename));

    for (const filename of migrationFiles) {
      if (appliedSet.has(filename)) {
        continue;
      }

      const fullPath = path.join(migrationsDir, filename);
      const sql = fs.readFileSync(fullPath, "utf8");
      await client.query(sql);
      await client.query(
        "INSERT INTO schema_migrations (filename) VALUES ($1)",
        [filename]
      );
      appliedNow.push(filename);
    }

    await client.query("COMMIT");
    return appliedNow;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

if (require.main === module) {
  runMigrations()
    .then(async (applied) => {
      if (applied.length === 0) {
        console.log("Database migrations are already up to date.");
      } else {
        console.log(`Applied migrations: ${applied.join(", ")}`);
      }
      await pool.end();
    })
    .catch(async (err) => {
      console.error("Migration failed:", err);
      await pool.end();
      process.exit(1);
    });
}
