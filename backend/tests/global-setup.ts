import { execSync } from "node:child_process";

export default function setup() {
  const databaseUrl = process.env.DATABASE_URL;

  if (!databaseUrl) {
    throw new Error("DATABASE_URL is not set. Run the tests with `npm test`.");
  }

  const databaseName = new URL(databaseUrl).pathname.replace("/", "");

  if (!databaseName.endsWith("_test")) {
    throw new Error(
      `Refusing to run tests on database "${databaseName}". The test database name must end with "_test".`,
    );
  }

  execSync("npx prisma migrate deploy", { stdio: "inherit", env: process.env });
}