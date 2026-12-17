import app from "./app.js";
import { env } from "./config/env.js";
import { logger } from "./lib/logger.js";
import { prisma } from "./lib/prisma.js";
import { expirePendingBookings } from "./services/booking-expiry.service.js";

let expirySweep: Promise<void> | undefined;
function sweepExpiredBookings() {
  if (expirySweep) {
    return;
  }

  expirySweep = expirePendingBookings(new Date())
    .then(() => undefined)
    .catch((err: unknown) => logger.error({ err }, "Could not expire pending bookings"))
    .finally(() => { expirySweep = undefined; });
}

const server = app.listen(env.PORT, () => {
  logger.info(`HotelBook API running on http://localhost:${env.PORT} (${env.NODE_ENV})`);
  sweepExpiredBookings();
});
const expiryTimer = setInterval(sweepExpiredBookings, 60_000);
expiryTimer.unref();

const shutdown = (signal: string) => {
  logger.info(`${signal} received, shutting down`);
  clearInterval(expiryTimer);
  server.close(async () => {
    await expirySweep;
    await prisma.$disconnect();
    process.exit(0);
  });
};

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
