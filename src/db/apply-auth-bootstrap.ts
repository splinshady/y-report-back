import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Pool } from "pg";

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error("DATABASE_URL is not set");
}

const sql = readFileSync(resolve("drizzle/auth-bootstrap.sql"), "utf8")
  .split("--> statement-breakpoint")
  .map((statement) => statement.trim())
  .filter((statement) => statement.length > 0);

const pool = new Pool({ connectionString });

try {
  for (const statement of sql) {
    await pool.query(statement);
  }
} finally {
  await pool.end();
}
