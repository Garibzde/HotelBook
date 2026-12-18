import { prisma } from "../../src/lib/prisma.js";

export async function resetDatabase() {
  const databaseUrl = process.env.DATABASE_URL ?? "";

  if (!databaseUrl.includes("_test")) {
    throw new Error("resetDatabase() refused to run on a non-test database");
  }

  await prisma.$executeRawUnsafe(
    `TRUNCATE TABLE "BookingConfirmationEmail", "Review", "Payment", "Booking", "Image", "Room", "User", "Hotel" RESTART IDENTITY CASCADE`,
  );
}
