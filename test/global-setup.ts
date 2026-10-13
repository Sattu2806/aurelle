import { execSync } from "node:child_process";

/**
 * Migrate and seed the test database. Nothing is wiped: every test works under its own
 * random session id, and the seed's upsert restores catalogue prices and stock each run.
 */
export default function setup() {
  const url = process.env.TEST_DATABASE_URL ?? "postgresql://satendermaurya@localhost:5432/aurelle_test";
  const env = { ...process.env, DATABASE_URL: url };
  execSync("npx prisma migrate deploy", { env, stdio: "pipe" });
  execSync("npx tsx prisma/seed.ts", { env, stdio: "pipe" });
}
