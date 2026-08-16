import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import * as schema from "./schema";

const { Pool } = pg;

const pool = process.env.DATABASE_URL
  ? new Pool({ connectionString: process.env.DATABASE_URL })
  : null;

export const postgresDb = pool ? drizzle(pool, { schema }) : null;

export function getPostgresDb() {
  if (!postgresDb) {
    throw new Error(
      "DATABASE_URL must be set when DATABASE_PROVIDER=postgres.",
    );
  }
  return postgresDb;
}